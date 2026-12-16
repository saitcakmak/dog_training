/* Screens — Renders all app screens */
const Screens = (() => {
  const $ = id => document.getElementById(id);
  const fmtDur = History.formatDuration;

  // Escape user/synced text before interpolating into innerHTML. Notes and
  // ratings can arrive via the shared Google Sheet, so they are not trusted.
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function renderDashboard() {
    const suggested = Settings.getSuggestedGoalDuration();
    const count = Sheets.getSessionCount();
    const last = Sheets.getLastSession();
    const lastDate = last ? History.formatDate(last.date) : '—';
    const lastRating = last ? last.rating : Settings.get('lastRating');

    $('screen-dashboard').innerHTML = `
      <h1 class="page-title">🐾 Separation Anxiety Trainer</h1>
      <div class="suggestion-card">
        <div class="suggestion-label">Next Goal Duration</div>
        <div class="suggestion-value">${fmtDur(suggested)}</div>
        <div class="suggestion-sub">${lastRating ? `Based on last rating: ${esc(History.ratingLabel(lastRating))}` : (count > 0 ? 'Based on your last session' : 'Start your first session!')}</div>
      </div>
      <div class="stats-row" style="grid-template-columns:1fr 1fr">
        <div class="stat-card"><div class="stat-value">${count}</div><div class="stat-label">Sessions</div></div>
        <div class="stat-card"><div class="stat-value">${esc(lastDate)}</div><div class="stat-label">Last Session</div></div>
      </div>
      <button class="btn btn-primary" id="btn-start-training" style="margin-bottom:14px">Start Training</button>
      <button class="btn btn-secondary" id="btn-quick-add">+ Add Past Session</button>`;

    $('btn-start-training').onclick = () => App.showScreen('setup');
    $('btn-quick-add').onclick = () => _showAddHistoricalModal();
  }

  function renderSetup() {
    const s = Settings.getAll();
    const goalDur = Settings.getSuggestedGoalDuration();
    const plan = Session.buildPlan(goalDur, s.warmupCount, s.warmupMode);

    $('screen-setup').innerHTML = `
      <h1 class="page-title">Session Setup</h1>
      <div class="card">
        <div class="section-title">Warm-up Steps</div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
          <span>Count</span>
          <div class="stepper">
            <button class="stepper-btn" id="wu-minus">−</button>
            <span class="stepper-value" id="wu-count">${s.warmupCount}</span>
            <button class="stepper-btn" id="wu-plus">+</button>
          </div>
        </div>
        <div class="toggle-group" style="margin-bottom:14px">
          <button class="toggle-option ${s.warmupMode==='increasing'?'active':''}" data-mode="increasing">Increasing</button>
          <button class="toggle-option ${s.warmupMode==='randomized'?'active':''}" data-mode="randomized">Randomized</button>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:8px">Warm-ups scale with the goal (up to half of it, max 30s). Edit any step below to override.</div>
      </div>
      <div class="card">
        <div class="section-title">Goal Duration</div>
        <div class="stepper" style="justify-content:center">
          <button class="stepper-btn" id="goal-minus">−</button>
          <span class="stepper-value" id="goal-dur" style="font-size:24px;min-width:80px">${fmtDur(goalDur)}</span>
          <button class="stepper-btn" id="goal-plus">+</button>
        </div>
        <div style="display:flex; gap:10px; margin-top:14px; align-items:flex-end">
          <div style="flex:1"><input class="input" type="number" id="goal-min" value="${Math.floor(goalDur / 60)}" min="0" inputmode="numeric"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center">Minutes</div></div>
          <div style="flex:1"><input class="input" type="number" id="goal-sec" value="${goalDur % 60}" min="0" max="59" inputmode="numeric"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center">Seconds</div></div>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:8px;text-align:center">Suggested goal shown above — type minutes:seconds to override it</div>
      </div>
      <div class="section-title" style="margin-top:20px">Plan Preview</div>
      <ul class="step-list" id="setup-step-list"></ul>
      <button class="btn btn-secondary btn-sm" id="btn-regen" style="margin-bottom:14px">🔄 Regenerate Warm-ups</button>
      <button class="btn btn-primary" id="btn-begin-session">Begin Session</button>
      <button class="btn btn-secondary" id="btn-back-dash" style="margin-top:10px">Cancel</button>`;

    let currentGoal = goalDur;
    let currentCount = s.warmupCount;
    let currentMode = s.warmupMode;

    function buildAndRefreshPlanList() {
      Session.buildPlan(currentGoal, currentCount, currentMode);
      refreshPlanList();
    }

    function refreshPlanList() {
      const p = Session.getPlan();
      const list = $('setup-step-list');
      list.innerHTML = p.map((step, i) => `
        <li class="step-item" data-idx="${i}">
          <div class="step-dot"></div>
          <div class="step-info">
            <div class="step-type">${step.type === 'goal' ? '🎯 Goal' : `Warm-up ${i+1}`}</div>
            <div class="step-duration">${fmtDur(step.durationSec)}</div>
          </div>
          <button class="step-edit-btn" data-idx="${i}">Edit</button>
        </li>`).join('');
      list.querySelectorAll('.step-edit-btn').forEach(btn => {
        btn.onclick = () => _showEditStepModal(parseInt(btn.dataset.idx), () => {
          // If the goal step was edited, sync the stepper/override inputs
          currentGoal = Session.getGoalDuration();
          syncGoalInputs();
          refreshPlanList();
        });
      });
    }
    buildAndRefreshPlanList();

    $('wu-minus').onclick = () => { currentCount = Math.max(0, currentCount-1); $('wu-count').textContent = currentCount; buildAndRefreshPlanList(); };
    $('wu-plus').onclick = () => { currentCount = Math.min(10, currentCount+1); $('wu-count').textContent = currentCount; buildAndRefreshPlanList(); };

    $('screen-setup').querySelectorAll('.toggle-option').forEach(btn => {
      btn.onclick = () => {
        $('screen-setup').querySelectorAll('.toggle-option').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentMode = btn.dataset.mode;
        buildAndRefreshPlanList();
      };
    });

    const goalStep = 5;
    function syncGoalInputs() {
      $('goal-dur').textContent = fmtDur(currentGoal);
      $('goal-min').value = Math.floor(currentGoal / 60);
      $('goal-sec').value = currentGoal % 60;
    }
    function setGoal(sec) {
      currentGoal = Math.max(5, Math.round(sec) || 5);
      syncGoalInputs();
      buildAndRefreshPlanList();
    }
    // Read the override inputs (returns true if they changed the goal).
    // Called on input change and again on Begin, so typing a value and
    // tapping Begin without leaving the field still applies it.
    function applyGoalOverride() {
      const min = parseInt($('goal-min').value) || 0;
      const sec = parseInt($('goal-sec').value) || 0;
      const total = Math.max(5, min * 60 + sec);
      if (total !== currentGoal) { setGoal(total); return true; }
      syncGoalInputs(); // normalize e.g. 90 seconds -> 1m 30s
      return false;
    }
    $('goal-minus').onclick = () => setGoal(currentGoal - (currentGoal > 60 ? 15 : goalStep));
    $('goal-plus').onclick = () => setGoal(currentGoal + (currentGoal >= 60 ? 15 : goalStep));
    $('goal-min').onchange = applyGoalOverride;
    $('goal-sec').onchange = applyGoalOverride;
    $('btn-regen').onclick = buildAndRefreshPlanList;
    $('btn-back-dash').onclick = () => App.showScreen('dashboard');

    $('btn-begin-session').onclick = () => {
      applyGoalOverride();
      Settings.setAll({ warmupCount: currentCount, warmupMode: currentMode });
      Session.startSession();
      renderTimer();
      App.showScreen('timer', true);
    };
  }

  function renderTimer() {
    const plan = Session.getPlan();
    const stepIdx = Session.getCurrentStepIndex();
    const step = Session.getCurrentStep();
    if (!step) return;

    const circumference = 2 * Math.PI * 108;

    $('screen-timer').innerHTML = `
      <div class="timer-header text-center mb-8">
        <div class="timer-step-label">${step.type === 'goal' ? '🎯 Goal Step' : `Warm-up ${stepIdx+1} of ${plan.length-1}`}</div>
        <div class="timer-step-duration">Target: ${fmtDur(step.durationSec)}</div>
      </div>
      <div class="timer-display">
        <div class="timer-ring">
          <svg viewBox="0 0 240 240">
            <circle class="timer-ring-bg" cx="120" cy="120" r="108"/>
            <circle class="timer-ring-progress" cx="120" cy="120" r="108"
              stroke-dasharray="${circumference}" stroke-dashoffset="0" id="timer-progress"/>
          </svg>
          <div class="timer-time" id="timer-text">${fmtDur(step.durationSec)}</div>
          <div id="timer-overtime-label" class="timer-overtime-label hidden">Overtime</div>
        </div>
      </div>
      <div class="timer-controls">
        <button class="btn btn-primary btn-sm" id="btn-timer-start">Start</button>
        <button class="btn btn-secondary btn-sm hidden" id="btn-timer-pause">Pause</button>
        <button class="btn btn-secondary btn-sm hidden" id="btn-timer-resume">Resume</button>
        <button class="btn btn-primary btn-sm hidden" id="btn-timer-finish">Finish Step</button>
      </div>
      <div class="hidden" id="timer-next-area" style="margin-top:14px">
        <button class="btn btn-primary" id="btn-timer-next">${Session.isLastStep() ? 'Complete Session' : 'Next Step →'}</button>
      </div>
      <ul class="step-list" style="margin-top:24px" id="timer-step-overview"></ul>`;

    _renderStepOverview();

    const onTick = (remaining, total, overtime, elapsed) => {
      if (remaining === 0) {
        $('btn-timer-finish').classList.remove('btn-primary');
        $('btn-timer-finish').classList.add('btn-success');
      } else {
        $('btn-timer-finish').classList.add('btn-primary');
        $('btn-timer-finish').classList.remove('btn-success');
      }

      if (overtime > 0) {
        $('timer-text').textContent = '+' + fmtDur(overtime);
        $('timer-text').classList.add('text-accent');
        $('timer-overtime-label').classList.remove('hidden');
        $('timer-progress').setAttribute('stroke-dashoffset', 0); // Keep full
        $('timer-progress').classList.add('overtime-ring');
      } else {
        $('timer-text').textContent = fmtDur(remaining);
        const pct = (total - remaining) / total;
        $('timer-progress').setAttribute('stroke-dashoffset', circumference * (1 - pct));
        $('timer-text').classList.remove('text-accent');
        $('timer-overtime-label').classList.add('hidden');
        $('timer-progress').classList.remove('overtime-ring');
      }
    };


    $('btn-timer-start').onclick = () => {
      Timer.start(step.durationSec, { onTick });
      $('btn-timer-start').classList.add('hidden');
      $('btn-timer-pause').classList.remove('hidden');
      $('btn-timer-finish').classList.remove('hidden');
    };

    $('btn-timer-pause').onclick = () => {
      Timer.pause();
      $('btn-timer-pause').classList.add('hidden');
      $('btn-timer-resume').classList.remove('hidden');
    };

    $('btn-timer-resume').onclick = () => {
      Timer.resume();
      $('btn-timer-resume').classList.add('hidden');
      $('btn-timer-pause').classList.remove('hidden');
    };

    const finishBtn = $('btn-timer-finish');
    finishBtn.onclick = () => {
      const isOvertime = Timer.getElapsed() >= step.durationSec;
      
      if (isOvertime || finishBtn.dataset.confirmed) {
        const elapsed = Timer.getElapsed();
        Timer.stop();
        Session.recordStepActual(elapsed);
        
        $('btn-timer-pause').classList.add('hidden');
        $('btn-timer-finish').classList.add('hidden');
        $('timer-next-area').classList.remove('hidden');
        _renderStepOverview();
      } else {
        finishBtn.dataset.confirmed = 'true';
        finishBtn.textContent = 'Tap to Confirm';
        setTimeout(() => {
          finishBtn.dataset.confirmed = '';
          finishBtn.textContent = 'Finish Step';
        }, 3000);
      }
    };


    $('btn-timer-next').onclick = () => {
      _finishStep();
    };
  }

  function _finishStep() {
    if (Session.isLastStep()) {
      renderComplete();
      App.showScreen('complete', true);
    } else {
      Session.advanceStep();
      renderTimer();
    }
  }

  function _renderStepOverview() {
    const plan = Session.getPlan();
    const cur = Session.getCurrentStepIndex();
    const el = $('timer-step-overview');
    if (!el) return;
    el.innerHTML = plan.map((s, i) => {
      const cls = i < cur ? 'completed' : i === cur ? 'active' : '';
      const label = s.type === 'goal' ? '🎯 Goal' : `Warm-up ${i+1}`;
      return `<li class="step-item ${cls}"><div class="step-dot"></div><div class="step-info">
        <div class="step-type">${label}</div><div class="step-duration">${fmtDur(s.durationSec)}</div>
      </div></li>`;
    }).join('');
  }

  function renderComplete() {
    const plan = Session.getPlan();
    const goalDur = Session.getGoalDuration();

    $('screen-complete').innerHTML = `
      <h1 class="page-title">Session Complete! 🎉</h1>
      <div class="card"><div class="section-title">Steps Summary</div>
        ${plan.map((s,i) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">
          <span>${s.type==='goal'?'🎯 Goal':`Warm-up ${i+1}`}</span>
          <span style="font-family:var(--font-mono)">${fmtDur(s.actualDurationSec ?? s.durationSec)} / ${fmtDur(s.durationSec)}</span>
        </div>`).join('')}
      </div>
      <div class="card">
        <div class="section-title">How did it go?</div>
        <div class="rating-group" id="rating-group">
          <button class="rating-btn" data-rating="too_hard">Too Hard</button>
          <button class="rating-btn" data-rating="good">Good</button>
          <button class="rating-btn" data-rating="amazing">Amazing</button>
        </div>
      </div>
      <div class="input-group"><label>Session Notes</label>
        <textarea class="input" id="complete-notes" placeholder="How was your dog? Any observations..." rows="3"></textarea>
      </div>
      <button class="btn btn-primary" id="btn-save-session" disabled>Save Session</button>
      <div id="save-rating-hint" style="font-size:12px;color:var(--text-muted);margin-top:8px;text-align:center">Pick a rating above to save — it drives the next goal suggestion.</div>
      <button class="btn btn-secondary" id="btn-complete-discard" style="margin-top:14px; color: var(--red); border-color: rgba(248, 113, 113, 0.3);">Discard Session</button>`;

    $('rating-group').querySelectorAll('.rating-btn').forEach(btn => {
      btn.onclick = () => {
        $('rating-group').querySelectorAll('.rating-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Session.setRating(btn.dataset.rating);
        $('btn-save-session').disabled = false;
        $('save-rating-hint').classList.add('hidden');
      };
    });

    $('btn-save-session').onclick = (e) => {
      if (e.currentTarget.disabled || !Session.getRating()) return;
      e.currentTarget.disabled = true;
      Session.setSessionNotes($('complete-notes').value);
      const rating = Session.getRating();
      const data = Session.exportSession();
      Sheets.saveSessionLocal(data);
      Settings.setAll({ lastGoalDurationSec: goalDur, lastRating: rating });
      Sheets.syncToSheets(); // fire and forget
      App.showScreen('dashboard');
    };

    const discardBtn = $('btn-complete-discard');
    discardBtn.onclick = () => {
      if (discardBtn.dataset.confirmed) {
        App.showScreen('dashboard');
      } else {
        discardBtn.dataset.confirmed = 'true';
        discardBtn.textContent = 'Tap to Confirm Discard';
        discardBtn.style.background = 'var(--red)';
        discardBtn.style.color = 'white';
        setTimeout(() => {
          discardBtn.dataset.confirmed = '';
          discardBtn.textContent = 'Discard Session';
          discardBtn.style.background = '';
          discardBtn.style.color = 'var(--red)';
        }, 3000);
      }
    };
  }

  function renderProgress() {
    const data = Sheets.getGoalDurationSeries();
    const sessionCount = Sheets.getSessionCount();
    const chartAvailable = typeof Chart !== 'undefined';
    $('screen-progress').innerHTML = `
      <h1 class="page-title">Progress</h1>
      ${data.length === 0 ? '<div class="empty-state"><div class="empty-state-icon">📈</div><div class="empty-state-text">Complete your first session to see progress!</div></div>' :
      `${chartAvailable ? '<div class="chart-container"><canvas id="progress-chart"></canvas></div>'
        : '<div class="empty-state"><div class="empty-state-text">Chart unavailable.</div></div>'}
       <div class="stats-row">
         <div class="stat-card"><div class="stat-value">${sessionCount}</div><div class="stat-label">Sessions</div></div>
         <div class="stat-card"><div class="stat-value">${fmtDur(data[data.length-1].duration)}</div><div class="stat-label">Latest</div></div>
         <div class="stat-card"><div class="stat-value">${fmtDur(Math.max(...data.map(d=>d.duration)))}</div><div class="stat-label">Best</div></div>
       </div>`}`;
    if (data.length > 0 && chartAvailable) setTimeout(() => ChartView.render('progress-chart'), 50);
  }

  function renderHistory() {
    const sessions = Sheets.getAllSessions();
    $('screen-history').innerHTML = `
      <h1 class="page-title">History</h1>
      <button class="btn btn-secondary btn-sm" id="btn-add-past" style="margin-bottom:16px">+ Add Past Session</button>
      <div id="history-list">
        ${sessions.length === 0 ? '<div class="empty-state"><div class="empty-state-icon">📋</div><div class="empty-state-text">No sessions recorded yet</div></div>' :
        sessions.map(s => {
          const goalDur = History.getGoalDuration(s);
          const rc = History.ratingClass(s.rating);
          return `<div class="history-item" data-id="${esc(s.sessionId)}">
            <div class="history-rating ${rc}">${esc(History.ratingShort(s.rating))}</div>
            <div class="history-info">
              <div class="history-date">${esc(History.formatDate(s.date))}</div>
              <div class="history-detail">Goal: ${fmtDur(goalDur)}${s.sessionNotes ? ' • '+esc(s.sessionNotes.slice(0,40)) : ''}</div>
            </div>
            <div class="history-chevron">›</div>
          </div>`;
        }).join('')}
      </div>`;
    $('btn-add-past').onclick = () => _showAddHistoricalModal();
    $('history-list').querySelectorAll('.history-item').forEach(el => {
      el.onclick = () => _showSessionDetailModal(el.dataset.id);
    });
  }

  function renderSettings() {
    const s = Settings.getAll();
    const syncTime = s.lastSyncTime ? new Date(s.lastSyncTime).toLocaleString() : 'Never';
    $('screen-settings').innerHTML = `
      <h1 class="page-title">Settings</h1>
      <div class="card">
        <div class="section-title">Google Sheets Sync</div>
        <div class="input-group"><label>Apps Script Web App URL</label>
          <input class="input" id="settings-sheets-url" value="${esc(s.sheetsWebAppUrl||'')}" placeholder="https://script.google.com/...">
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-bottom:12px">
          Ensure script is deployed as <b>"Execute as: Me"</b> and <b>"Who has access: Anyone"</b>.
          <br>Last sync: <span id="last-sync-time">${syncTime}</span>
          <br><span id="pending-sync">${Sheets.getPendingCount() > 0 ? `${Sheets.getPendingCount()} change(s) waiting to push` : 'All changes pushed'}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" id="btn-sync-validate">Validate</button>
          <button class="btn btn-secondary btn-sm" id="btn-sync-push">Push to Sheet</button>
          <button class="btn btn-secondary btn-sm" id="btn-sync-pull">Pull from Sheet</button>
        </div>
        <div id="sync-status" style="margin-top:8px;font-size:13px;color:var(--text-muted)"></div>
        <div style="margin-top:12px;font-size:13px">
          <a href="https://github.com/saitcakmak/dog_training#readme" target="_blank" rel="noopener" style="color:var(--accent)">Full setup &amp; user guide ↗</a>
          <span style="color:var(--text-muted)"> — Google Sheets setup, how sessions work, troubleshooting</span>
        </div>
      </div>
      <div class="card">
        <div class="section-title">Defaults</div>
        <div class="settings-row">
          <div><div class="settings-label">Vibration</div></div>
          <button class="btn btn-sm btn-secondary" id="btn-toggle-vib" style="width:auto">${s.vibrationEnabled?'On':'Off'}</button>
        </div>
        <div class="settings-row">
          <div><div class="settings-label">Wake Lock</div><div class="settings-desc">Keep screen on during timer</div></div>
          <button class="btn btn-sm btn-secondary" id="btn-toggle-wake" style="width:auto">${s.wakeLockEnabled?'On':'Off'}</button>
        </div>
      </div>`;

    const urlInput = $('settings-sheets-url');
    // Save as they type/paste so tapping Push immediately still uses it;
    // validate live so the warning appears and clears as they edit
    const onUrlEdit = (e) => {
      const v = e.target.value.trim();
      Settings.set('sheetsWebAppUrl', v);
      if (v && !(v.startsWith('https://script.google.com/') && v.endsWith('/exec'))) {
        $('sync-status').textContent = 'Warning: that does not look like an Apps Script Web App URL (expected https://script.google.com/.../exec).';
      } else if ($('sync-status').textContent.startsWith('Warning:')) {
        $('sync-status').textContent = '';
      }
    };
    urlInput.oninput = onUrlEdit;
    urlInput.onchange = onUrlEdit;
    function refreshSyncMeta() {
      const t = Settings.get('lastSyncTime');
      $('last-sync-time').textContent = t ? new Date(t).toLocaleString() : 'Never';
      const pending = Sheets.getPendingCount();
      $('pending-sync').textContent = pending > 0 ? `${pending} change(s) waiting to push` : 'All changes pushed';
    }
    $('btn-sync-validate').onclick = async (e) => {
      const v = urlInput.value.trim();
      if (!v) {
        $('sync-status').textContent = 'Enter your Apps Script Web App URL first, then tap Validate.';
        return;
      }
      if (!(v.startsWith('https://script.google.com/') && v.endsWith('/exec'))) {
        $('sync-status').textContent = 'Warning: that does not look like an Apps Script Web App URL (expected https://script.google.com/.../exec).';
        return;
      }
      e.currentTarget.disabled = true;
      $('sync-status').textContent = 'Validating: pushing queued changes, then pulling from sheet...';
      const r = await Sheets.syncNow();
      e.currentTarget.disabled = false;
      if (r.push.success && r.pull.success) {
        $('sync-status').textContent = `✓ Connection works. Push: ${r.push.message}. Pull: ${r.pull.message}.`;
      } else {
        const parts = [];
        if (!r.push.success) parts.push(`Push failed: ${r.push.error}`);
        if (!r.pull.success) parts.push(`Pull failed: ${r.pull.error}`);
        if (r.push.success) parts.push(`Push: ${r.push.message}`);
        if (r.pull.success) parts.push(`Pull: ${r.pull.message}`);
        $('sync-status').textContent = '✗ ' + parts.join(' ');
      }
      refreshSyncMeta();
    };
    $('btn-sync-push').onclick = async () => {
      $('sync-status').textContent = 'Syncing...';
      const r = await Sheets.syncToSheets();
      $('sync-status').textContent = r.success ? r.message : r.error;
      refreshSyncMeta();
    };
    $('btn-sync-pull').onclick = async () => {
      $('sync-status').textContent = 'Fetching...';
      const r = await Sheets.fetchFromSheets();
      $('sync-status').textContent = r.success ? r.message : r.error;
      refreshSyncMeta();
    };
    $('btn-toggle-vib').onclick = (e) => { Settings.set('vibrationEnabled', !Settings.get('vibrationEnabled')); e.target.textContent = Settings.get('vibrationEnabled')?'On':'Off'; };
    $('btn-toggle-wake').onclick = (e) => { Settings.set('wakeLockEnabled', !Settings.get('wakeLockEnabled')); e.target.textContent = Settings.get('wakeLockEnabled')?'On':'Off'; };
  }

  // --- Modals ---
  function _showAddHistoricalModal() {
    const _now = new Date();
    const _pad = n => String(n).padStart(2, '0');
    const today = `${_now.getFullYear()}-${_pad(_now.getMonth() + 1)}-${_pad(_now.getDate())}`;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal">
      <div class="modal-title">Add Past Session</div>
      <div class="input-group"><label>Date</label><input class="input" type="date" id="hist-date" value="${today}"></div>
      <div class="input-group"><label>Goal Duration</label>
        <div style="display:flex; gap:10px;">
          <div style="flex:1;"><input class="input" type="number" id="hist-dur-min" value="0" min="0" placeholder="Min"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center;">Minutes</div></div>
          <div style="flex:1;"><input class="input" type="number" id="hist-dur-sec" value="30" min="0" max="59" placeholder="Sec"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center;">Seconds</div></div>
        </div>
      </div>
      <div class="input-group"><label>How did it go?</label>
        <div class="rating-group" id="hist-rating">
          <button class="rating-btn" data-rating="too_hard">Too Hard</button>
          <button class="rating-btn" data-rating="good">Good</button>
          <button class="rating-btn" data-rating="amazing">Amazing</button>
        </div>
      </div>
      <div class="input-group"><label>Notes</label><textarea class="input" id="hist-notes" rows="2" placeholder="Optional"></textarea></div>
      <div id="hist-error" style="color:var(--red);font-size:13px;margin-bottom:8px"></div>
      <button class="btn btn-primary" id="btn-hist-save">Save</button>
      <button class="btn btn-secondary" id="btn-hist-cancel" style="margin-top:8px">Cancel</button>
    </div>`;
    document.body.appendChild(overlay);

    let rating = 'good';
    overlay.querySelectorAll('.rating-btn').forEach(btn => {
      btn.onclick = () => {
        overlay.querySelectorAll('.rating-btn').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        rating = btn.dataset.rating;
      };
    });
    overlay.querySelector('[data-rating="good"]').classList.add('active');

    overlay.querySelector('#btn-hist-cancel').onclick = () => overlay.remove();
    overlay.querySelector('#btn-hist-save').onclick = (e) => {
      if (e.currentTarget.disabled) return;
      const dateVal = overlay.querySelector('#hist-date').value;
      const min = parseInt(overlay.querySelector('#hist-dur-min').value) || 0;
      const sec = parseInt(overlay.querySelector('#hist-dur-sec').value) || 0;
      const totalSec = (min * 60) + sec;
      const errEl = overlay.querySelector('#hist-error');
      if (!dateVal) { errEl.textContent = 'Please pick a date.'; return; }
      if (dateVal > today) { errEl.textContent = 'Date cannot be in the future.'; return; }
      if (totalSec < 5) { errEl.textContent = 'Goal duration must be at least 5 seconds.'; return; }
      const saved = Sheets.addHistoricalSession(
        dateVal,
        totalSec,
        rating,
        overlay.querySelector('#hist-notes').value
      );
      if (!saved) { errEl.textContent = 'That date is not valid.'; return; }
      e.currentTarget.disabled = true;
      Sheets.syncToSheets(); // fire and forget; queue retries if offline
      overlay.remove();
      Screens.refresh();
    };
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  }

  function _showEditStepModal(stepIdx, onSave) {
    const plan = Session.getPlan();
    const step = plan[stepIdx];
    if (!step) return;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal">
      <div class="modal-title">Edit ${step.type === 'goal' ? 'Goal' : 'Warm-up'} Duration</div>
      <div class="input-group"><label>Duration</label>
        <div style="display:flex; gap:10px;">
          <div style="flex:1;"><input class="input" type="number" id="edit-dur-min" value="${Math.floor(step.durationSec / 60)}" min="0" inputmode="numeric"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center;">Minutes</div></div>
          <div style="flex:1;"><input class="input" type="number" id="edit-dur-sec" value="${step.durationSec % 60}" min="0" max="59" inputmode="numeric"><div style="font-size:12px;color:var(--text-muted);margin-top:4px;text-align:center;">Seconds</div></div>
        </div>
      </div>
      <div id="edit-error" style="color:var(--red);font-size:13px;margin-bottom:8px"></div>
      <button class="btn btn-primary" id="btn-edit-save">Save</button>
      <button class="btn btn-secondary" id="btn-edit-cancel" style="margin-top:8px">Cancel</button>
    </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#btn-edit-cancel').onclick = () => overlay.remove();
    overlay.querySelector('#btn-edit-save').onclick = () => {
      const min = parseInt(overlay.querySelector('#edit-dur-min').value) || 0;
      const sec = parseInt(overlay.querySelector('#edit-dur-sec').value) || 0;
      const total = min * 60 + sec;
      const minAllowed = step.type === 'goal' ? 5 : 1;
      if (total < minAllowed) {
        overlay.querySelector('#edit-error').textContent =
          `Duration must be at least ${minAllowed} second${minAllowed === 1 ? '' : 's'}.`;
        return;
      }
      Session.updateStepDuration(stepIdx, total);
      overlay.remove();
      if (onSave) onSave();
    };
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  }

  function _showSessionDetailModal(sessionId) {
    const sessions = Sheets.getAllSessions();
    const s = sessions.find(x => x.sessionId === sessionId);
    if (!s) return;
    const goalDur = History.getGoalDuration(s);
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal">
      <div class="modal-title">${esc(History.formatDate(s.date))}</div>
      <div class="card" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;margin-bottom:8px">
          <span>Rating</span><span class="text-accent">${esc(History.ratingLabel(s.rating))}</span>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span>Goal Duration</span><span style="font-family:var(--font-mono)">${fmtDur(goalDur)}</span>
        </div>
      </div>
      ${s.steps ? `<div class="section-title">Steps</div>${s.steps.map((st,i)=>`
        <div class="step-item"><div class="step-dot" style="background:var(--green)"></div><div class="step-info">
          <div class="step-type">${st.stepType==='goal'?'🎯 Goal':`Warm-up ${i+1}`}</div>
          <div class="step-duration">${fmtDur(st.actualDurationSec ?? st.plannedDurationSec)}</div>
          ${st.notes?`<div style="font-size:12px;color:var(--text-muted);margin-top:2px">${esc(st.notes)}</div>`:''}
        </div></div>`).join('')}` : ''}
      ${s.sessionNotes ? `<div class="card" style="margin-top:14px"><div class="section-title">Notes</div><p style="font-size:14px;line-height:1.5">${esc(s.sessionNotes)}</p></div>` : ''}
      <button class="btn btn-danger btn-sm" id="btn-delete-session" style="margin-top:14px">Delete Session</button>
      <button class="btn btn-secondary" id="btn-detail-close" style="margin-top:8px">Close</button>
    </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#btn-detail-close').onclick = () => overlay.remove();
    const deleteBtn = overlay.querySelector('#btn-delete-session');
    deleteBtn.onclick = () => {
      if (deleteBtn.dataset.confirmed) {
        Sheets.deleteSessionLocal(sessionId);
        overlay.remove();
        Screens.refresh();
      } else {
        deleteBtn.dataset.confirmed = 'true';
        deleteBtn.textContent = 'Tap Again to Confirm';
        deleteBtn.style.background = 'var(--red)';
        deleteBtn.style.color = 'white';
        setTimeout(() => {
          deleteBtn.dataset.confirmed = '';
          deleteBtn.textContent = 'Delete Session';
          deleteBtn.style.background = '';
          deleteBtn.style.color = '';
        }, 3000);
      }
    };
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  }

  function refresh() {
    const active = document.querySelector('.screen.active');
    if (active) {
      const id = active.id.replace('screen-', '');
      const renderers = { dashboard: renderDashboard, progress: renderProgress, history: renderHistory, settings: renderSettings };
      if (renderers[id]) renderers[id]();
    }
  }

  return { renderDashboard, renderSetup, renderTimer, renderComplete, renderProgress, renderHistory, renderSettings, refresh };
})();
