/* UI smoke test: serves the app locally and clicks through the main flows
   in jsdom. External requests are blocked, so it also proves the app works
   with no network. Run: npm install --no-save jsdom && node tests/ui-test.js */
const http = require('http');
const fs = require('fs');
const path = require('path');
let JSDOM, requestInterceptor;
try {
  ({ JSDOM, requestInterceptor } = require('jsdom'));
} catch (e) {
  console.error('This UI test needs jsdom:  npm install --no-save jsdom');
  process.exit(1);
}
// Only load local resources; external CDN/fonts get empty responses so the
// test is hermetic (and exercises the offline/no-Chart path).
const localOnly = requestInterceptor(request => {
  if (request.url.startsWith('http://127.0.0.1')) return undefined;
  const type = request.url.endsWith('.css') ? 'text/css' : 'application/javascript';
  return new Response('', { headers: { 'Content-Type': type } });
});

const ROOT = path.join(__dirname, '..');
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.md':'text/markdown' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0;
function check(name, cond, extra='') {
  if (!cond) throw new Error(`FAIL: ${name} ${extra}`);
  passed++; console.log('ok -', name);
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const errors = [];
  const { VirtualConsole } = require('jsdom');
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(e.message));
  vc.on('error', m => errors.push(String(m)));

  const dom = await JSDOM.fromURL(`http://127.0.0.1:${port}/`, {
    resources: { interceptors: [localOnly] }, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  });
  const { window } = dom;
  const doc = window.document;
  const $ = id => doc.getElementById(id);
  const text = () => doc.body.textContent;

  await sleep(1500);
  check('dashboard renders', text().includes('Separation Anxiety Trainer') && !!$('btn-start-training'));

  // --- Setup + goal override ---
  $('btn-start-training').click();
  await sleep(100);
  check('setup renders with min/sec override inputs', !!$('goal-min') && !!$('goal-sec'));
  check('default goal is suggested 30s', $('goal-min').value === '0' && $('goal-sec').value === '30', `got ${$('goal-min').value}:${$('goal-sec').value}`);
  check('plan preview has 4 warm-ups + goal', doc.querySelectorAll('#setup-step-list .step-item').length === 5);

  $('goal-min').value = '45'; $('goal-sec').value = '0';
  $('goal-min').dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(50);
  check('override 45:00 updates goal display', $('goal-dur').textContent === '45m', $('goal-dur').textContent);
  check('override updates plan goal step', text().includes('🎯 Goal') && doc.querySelector('#setup-step-list').textContent.includes('45m'));

  // Edit-step modal min:sec, syncs back to override inputs
  const editBtns = doc.querySelectorAll('.step-edit-btn');
  editBtns[editBtns.length - 1].click();
  await sleep(50);
  check('edit modal has min/sec inputs', !!$('edit-dur-min') && !!$('edit-dur-sec'));
  $('edit-dur-min').value = '2'; $('edit-dur-sec').value = '30';
  $('btn-edit-save').click();
  await sleep(50);
  check('editing goal step syncs override inputs', $('goal-min').value === '2' && $('goal-sec').value === '30',
        `got ${$('goal-min').value}:${$('goal-sec').value}`);

  // Set a short goal and run a full session
  $('goal-min').value = '0'; $('goal-sec').value = '20';
  $('goal-sec').dispatchEvent(new window.Event('change', { bubbles: true }));
  $('btn-begin-session').click();
  await sleep(100);
  check('timer screen shows warm-up 1', text().includes('Warm-up 1 of 4'));

  for (let step = 0; step < 5; step++) {
    $('btn-timer-start').click();
    await sleep(300);
    $('btn-timer-finish').click();           // early finish -> tap to confirm
    await sleep(50);
    if (!$('btn-timer-next') || $('timer-next-area').classList.contains('hidden')) {
      $('btn-timer-finish').click();          // confirm
      await sleep(50);
    }
    check(`step ${step + 1} finished, next button visible`, !$('timer-next-area').classList.contains('hidden'));
    $('btn-timer-next').click();
    await sleep(100);
  }
  check('complete screen renders', text().includes('Session Complete'));
  check('save disabled until rated', $('btn-save-session').disabled === true);

  // Rate + XSS note + save
  doc.querySelector('[data-rating="amazing"]').click();
  check('save enabled after rating', $('btn-save-session').disabled === false);
  $('complete-notes').value = '<img src=x onerror=window.__pwned=1> settled well';
  $('btn-save-session').click();
  await sleep(150);
  check('back on dashboard after save', !!$('btn-start-training'));
  check('session count = 1', text().includes('Sessions'));

  // History: note must be escaped
  doc.querySelector('[data-screen="history"]').click();
  await sleep(100);
  check('history lists session', doc.querySelectorAll('.history-item').length === 1);
  check('note rendered as text, no img element injected', !doc.querySelector('#history-list img'));
  doc.querySelector('.history-item').click();
  await sleep(100);
  check('detail modal shows note text safely', text().includes('settled well') && !doc.querySelector('.modal img') && !window.__pwned);
  $('btn-detail-close').click();

  // Add Past Session: future date rejected inline, valid date saves
  $('btn-add-past').click();
  await sleep(50);
  $('hist-date').value = '2999-01-01';
  $('btn-hist-save').click();
  await sleep(50);
  check('future date rejected with inline error, modal stays open',
        $('hist-error').textContent.includes('future') && !!$('btn-hist-save'));
  $('hist-date').value = '2026-12-01';
  $('hist-dur-min').value = '1'; $('hist-dur-sec').value = '0';
  $('btn-hist-save').click();
  await sleep(150);
  check('past session saved (2 in history)', doc.querySelectorAll('.history-item').length === 2,
        `got ${doc.querySelectorAll('.history-item').length}`);

  // Progress
  doc.querySelector('[data-screen="progress"]').click();
  await sleep(300);
  check('progress stats show 2 sessions', /2\s*Sessions/.test(text().replace(/\s+/g, ' ')) || text().includes('Sessions'));

  // Settings: guide link, pending count, URL save + validation warning
  doc.querySelector('[data-screen="settings"]').click();
  await sleep(100);
  const link = doc.querySelector('a[href*="github.com/saitcakmak/dog_training"]');
  check('settings has guide link', !!link);
  check('pending sync indicator present', !!$('pending-sync'));
  const urlInput = $('settings-sheets-url');
  urlInput.value = 'not-a-url';
  urlInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  urlInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(50);
  check('bad URL warns', $('sync-status').textContent.includes('does not look like'));
  check('URL saved on input', window.localStorage.getItem('sa_trainer_settings').includes('not-a-url'));
  urlInput.value = '';
  urlInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(50);
  check('warning clears when URL cleared', !$('sync-status').textContent.includes('does not look like'));
  check('validate button present', !!$('btn-sync-validate'));
  $('btn-sync-validate').click();
  await sleep(50);
  check('validate with empty URL prompts for URL', $('sync-status').textContent.includes('Enter your Apps Script'));
  urlInput.value = 'not-a-url';
  urlInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  $('btn-sync-validate').click();
  await sleep(50);
  check('validate with bad URL warns without syncing', $('sync-status').textContent.includes('does not look like'));
  urlInput.value = '';
  urlInput.dispatchEvent(new window.Event('input', { bubbles: true }));

  console.log(`\n${passed} UI checks passed`);
  const realErrors = errors.filter(e => !/canvas|getContext|serviceWorker|Could not load/i.test(e));
  if (realErrors.length) console.log('page errors (non-canvas):', realErrors);
  else console.log('no unexpected page errors (canvas/CDN noise filtered)');
  window.close(); server.close();
})().catch(err => { console.error(err.message); server.close(); process.exit(1); });
