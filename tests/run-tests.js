/* Dependency-free tests for core logic. Run: node tests/run-tests.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = path.join(__dirname, '..', 'src');

function loadApp(fetchStub) {
  const store = {};
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    crypto: globalThis.crypto,
    navigator: {},
    fetch: fetchStub || (async () => { throw new Error('no fetch stub'); }),
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
    },
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const f of ['settings.js', 'timer.js', 'session.js', 'sheets.js', 'history.js']) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  }
  return { ctx, store, run: code => vm.runInContext(code, ctx) };
}

const mkSession = (id, date, goal, rating) => ({
  date, sessionId: id, rating, sessionNotes: '', warmupMode: 'increasing', warmupCount: 4,
  steps: [{ stepNumber: 5, stepType: 'goal', plannedDurationSec: goal, actualDurationSec: goal, notes: '' }],
});

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('ok -', name);
}

(async () => {
  await test('warm-ups scale to goal, capped at 50% of goal and 30s by default', () => {
    const { run } = loadApp();
    assert.deepStrictEqual([...run("Session.generateWarmups(10, 4, 'increasing')")], [1, 2, 3, 4]);
    assert.deepStrictEqual([...run("Session.generateWarmups(30, 4, 'increasing')")], [2, 4, 6, 9]);
    assert.deepStrictEqual([...run("Session.generateWarmups(300, 4, 'increasing')")], [17, 20, 23, 26]);
    // Long goal: still capped at 30s, still a ramp (not all 30s)
    const long = [...run("Session.generateWarmups(1800, 4, 'increasing')")];
    assert.ok(Math.max(...long) <= 30 && long[0] < long[3], `long-goal warm-ups ${long}`);
    // Short goal: no warm-up exceeds half the goal (rounded up)
    for (const goal of [5, 10, 30]) {
      for (let i = 0; i < 100; i++) {
        for (const w of run(`Session.generateWarmups(${goal}, 6, 'randomized')`)) {
          assert.ok(w >= 1 && w <= Math.ceil(goal / 2), `goal ${goal}: warm-up ${w} too long`);
        }
      }
    }
    assert.deepStrictEqual([...run("Session.generateWarmups(30, 0, 'increasing')")], []);
  });

  await test('suggestion multipliers from last actual + rating', () => {
    const { run } = loadApp();
    const setup = (goal, rating) => run(`(() => {
      localStorage.setItem('sa_trainer_sessions', JSON.stringify([${JSON.stringify(mkSession('a', '2026-01-01', goal, rating))}]));
      return Settings.getSuggestedGoalDuration();
    })()`);
    assert.strictEqual(setup(100, 'amazing'), 110);
    assert.strictEqual(setup(100, 'good'), 105);
    assert.strictEqual(setup(100, 'too_hard'), 90);
  });

  await test('suggestion ignores 0s actual, falls back to planned', () => {
    const { run } = loadApp();
    const s = mkSession('a', '2026-01-01', 60, 'good');
    s.steps[0].actualDurationSec = 0;
    const got = run(`(() => {
      localStorage.setItem('sa_trainer_sessions', JSON.stringify([${JSON.stringify(s)}]));
      return Settings.getSuggestedGoalDuration();
    })()`);
    assert.strictEqual(got, 63); // 60 * 1.05, not the 5s floor
  });

  await test('exportSession uses local calendar date', () => {
    const { run } = loadApp();
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const localToday = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const got = run(`(() => { Session.buildPlan(30, 0, 'increasing'); return Session.exportSession().date; })()`);
    assert.strictEqual(got, localToday);
  });

  await test('saveSessionLocal dedupes by sessionId', () => {
    const { run } = loadApp();
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('dup', '2026-01-01', 30, 'good'))})`);
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('dup', '2026-01-01', 45, 'amazing'))})`);
    assert.strictEqual(run('Sheets.getSessionCount()'), 1);
    assert.strictEqual(run('Sheets.getLastSession().steps[0].actualDurationSec'), 45);
  });

  await test('historical session validation', () => {
    const { run } = loadApp();
    assert.strictEqual(run("Sheets.addHistoricalSession('', 30, 'good', '')"), null);
    assert.strictEqual(run("Sheets.addHistoricalSession('2026-02-31', 30, 'good', '')"), null);
    assert.strictEqual(run("Sheets.addHistoricalSession('2999-01-01', 30, 'good', '')"), null);
    assert.ok(run("Sheets.addHistoricalSession('2020-01-01', 30, 'good', '')"));
  });

  await test('backfilling an old session does not overwrite suggestion state', () => {
    const { run } = loadApp();
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('new', '2026-06-01', 120, 'amazing'))})`);
    run("Settings.setAll({ lastGoalDurationSec: 120, lastRating: 'amazing' })");
    run("Sheets.addHistoricalSession('2026-01-01', 30, 'too_hard', '')");
    assert.strictEqual(run("Settings.get('lastGoalDurationSec')"), 120);
    assert.strictEqual(run("Settings.get('lastRating')"), 'amazing');
  });

  await test('push removes only sent queue entries (save-during-push race)', async () => {
    let resolveFetch;
    const fetchStub = () => new Promise(res => {
      resolveFetch = () => res({ ok: true, json: async () => ({ success: true, saved: 1, deleted: 0 }) });
    });
    const { run } = loadApp(fetchStub);
    run("Settings.set('sheetsWebAppUrl', 'https://script.google.com/x/exec')");
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('A', '2026-01-01', 30, 'good'))})`);
    const push = run('Sheets.syncToSheets()');
    await new Promise(r => setImmediate(r)); // let the fetch start
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('B', '2026-01-01', 40, 'good'))})`);
    resolveFetch();
    const result = await push;
    assert.strictEqual(result.success, true);
    assert.strictEqual(run('Sheets.getPendingCount()'), 1, 'session B must stay queued');
  });

  await test('pull from empty sheet does not wipe local history', async () => {
    const fetchStub = async () => ({ ok: true, json: async () => ({ sessions: [] }) });
    const { run } = loadApp(fetchStub);
    run("Settings.set('sheetsWebAppUrl', 'https://script.google.com/x/exec')");
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('A', '2026-01-01', 30, 'good'))})`);
    run("localStorage.setItem('sa_trainer_sync_queue', '[]')"); // pretend A already synced
    const result = await run('Sheets.fetchFromSheets()');
    assert.strictEqual(result.success, false);
    assert.strictEqual(run('Sheets.getSessionCount()'), 1, 'local history must survive');
  });

  await test('pull merges server sessions and protects queued local ones', async () => {
    const server = [mkSession('srv', '2026-01-02', 90, 'good')];
    const fetchStub = async () => ({ ok: true, json: async () => ({ sessions: server }) });
    const { run } = loadApp(fetchStub);
    run("Settings.set('sheetsWebAppUrl', 'https://script.google.com/x/exec')");
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('local', '2026-01-03', 45, 'amazing'))})`);
    const result = await run('Sheets.fetchFromSheets()');
    assert.strictEqual(result.success, true);
    assert.strictEqual(run('Sheets.getSessionCount()'), 2);
  });

  await test('syncNow pushes before pulling', async () => {
    const calls = [];
    const fetchStub = async (url, opts) => {
      calls.push(opts && opts.method === 'POST' ? 'push' : 'pull');
      return { ok: true, json: async () => (calls[calls.length - 1] === 'push'
        ? { success: true, saved: 1, deleted: 0 }
        : { sessions: [mkSession('A', '2026-01-01', 30, 'good')] }) };
    };
    const { run } = loadApp(fetchStub);
    run("Settings.set('sheetsWebAppUrl', 'https://script.google.com/x/exec')");
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('A', '2026-01-01', 30, 'good'))})`);
    const result = await run('Sheets.syncNow()');
    assert.deepStrictEqual(calls, ['push', 'pull']);
    assert.strictEqual(result.success, true);
    assert.strictEqual(run('Sheets.getPendingCount()'), 0);
  });

  const v7Id = ms => {
    const hex = ms.toString(16).padStart(12, '0');
    return `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-000000000000`;
  };

  await test('generateId produces time-ordered UUIDv7', async () => {
    const { run } = loadApp();
    const a = run('Session.generateId()');
    await new Promise(r => setTimeout(r, 5));
    const b = run('Session.generateId()');
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(b > a, 'later ID must sort after earlier ID');
  });

  await test('same-day sessions order chronologically; suggestion uses latest', () => {
    const { run } = loadApp();
    const morning = { ...mkSession(v7Id(Date.parse('2026-12-16T14:00:00Z')), '2026-12-16', 60, 'amazing') };
    const evening = { ...mkSession(v7Id(Date.parse('2026-12-16T23:00:00Z')), '2026-12-16', 30, 'too_hard') };
    run(`Sheets.saveSessionLocal(${JSON.stringify(morning)})`);
    run(`Sheets.saveSessionLocal(${JSON.stringify(evening)})`);
    assert.strictEqual(run('Sheets.getLastSession().steps[0].actualDurationSec'), 30);
    assert.strictEqual(run('Settings.getSuggestedGoalDuration()'), 27); // 30 * 0.9
  });

  await test('legacy UUIDv4 sessions still load and sort after timestamped same-day ones', () => {
    const { run } = loadApp();
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession('aaaaaaaa-0000-4000-8000-000000000000', '2026-12-16', 60, 'amazing'))})`);
    run(`Sheets.saveSessionLocal(${JSON.stringify(mkSession(v7Id(Date.parse('2026-12-16T23:00:00Z')), '2026-12-16', 30, 'too_hard'))})`);
    assert.strictEqual(run('Sheets.getSessionCount()'), 2);
    assert.strictEqual(run('Sheets.getLastSession().steps[0].actualDurationSec'), 30);
  });

  await test('pull preserves local createdAt and warm-up steps', async () => {
    const local = mkSession(v7Id(Date.parse('2026-12-16T23:00:00Z')), '2026-12-16', 30, 'good');
    local.createdAt = '2026-12-16T23:00:00.000Z';
    local.steps = [
      { stepNumber: 1, stepType: 'warmup', plannedDurationSec: 5, actualDurationSec: 5, notes: '' },
      { stepNumber: 2, stepType: 'goal', plannedDurationSec: 30, actualDurationSec: 30, notes: '' },
    ];
    // Server version: goal step only, no createdAt (what the sheet stores)
    const server = [mkSession(local.sessionId, '2026-12-16', 30, 'good')];
    const fetchStub = async () => ({ ok: true, json: async () => ({ sessions: server }) });
    const { run } = loadApp(fetchStub);
    run("Settings.set('sheetsWebAppUrl', 'https://script.google.com/x/exec')");
    run(`Sheets.saveSessionLocal(${JSON.stringify(local)})`);
    run("localStorage.setItem('sa_trainer_sync_queue', '[]')"); // already synced
    const result = await run('Sheets.fetchFromSheets()');
    assert.strictEqual(result.success, true);
    assert.strictEqual(run('Sheets.getLastSession().createdAt'), '2026-12-16T23:00:00.000Z');
    assert.strictEqual(run('Sheets.getLastSession().steps.length'), 2);
  });

  await test('progress series uses actual duration, including 0s', () => {
    const { run } = loadApp();
    const s = mkSession('s-zero', '2026-12-16', 0, 'good');
    s.steps[0].plannedDurationSec = 5;
    run(`Sheets.saveSessionLocal(${JSON.stringify(s)})`);
    assert.strictEqual(run('Sheets.getGoalDurationSeries()[0].duration'), 0);
  });

  console.log(`\n${passed} tests passed`);
})().catch(err => {
  console.error('FAIL:', err.message);
  process.exit(1);
});
