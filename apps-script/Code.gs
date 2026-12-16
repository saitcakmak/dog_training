/**
 * Google Apps Script — SA Trainer Backend
 *
 * Deploy as Web App:
 * 1. Open your Google Sheet
 * 2. Extensions → Apps Script
 * 3. Paste this code
 * 4. Click Deploy → New Deployment → Web App
 * 5. Execute as: Me, Who has access: Anyone
 * 6. Copy the URL and paste it in the app Settings
 *
 * Sheet Setup:
 * - Create a sheet named "Sessions" with headers:
 *   date | session_id | goal_planned_duration_sec | goal_actual_duration_sec | rating | session_notes | warmup_mode | warmup_count
 */

function doGet(e) {
  const action = e.parameter.action;

  if (action === 'getSessions') {
    return _jsonResponse(getSessions());
  }

  return _jsonResponse({ error: 'Unknown action' });
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  const action = body.action;

  if (action === 'syncData') {
    const result = syncData(body.sessions || [], body.deletions || []);
    return _jsonResponse(result);
  }

  // Backward compatibility
  if (action === 'saveSessions') {
    const result = syncData(body.sessions || [], []);
    return _jsonResponse(result);
  }

  return _jsonResponse({ error: 'Unknown action' });
}

const HEADERS = [
  'date', 'session_id', 'goal_planned_duration_sec', 'goal_actual_duration_sec',
  'rating', 'session_notes', 'warmup_mode', 'warmup_count'
];

function _headersMatch(sheet) {
  const current = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  return HEADERS.every((h, i) => current[i] === h);
}

function getSessions() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  // A missing tab is a setup error, not "no sessions" — returning an empty
  // list here would make the app treat local history as deleted.
  if (!sheet) return { error: 'No sheet tab named "Sessions" found. Create one (see setup instructions).' };

  const data = sheet.getDataRange().getValues();
  const hasDataRows = data.length > 1 && data.slice(1).some(row => row.some(cell => cell !== ''));
  if (!hasDataRows) return { sessions: [] };
  if (!_headersMatch(sheet)) {
    return { error: 'The "Sessions" tab headers do not match the expected layout: ' + HEADERS.join(' | ') };
  }

  const headers = data[0];
  const rows = data.slice(1);

  const sessions = [];
  rows.forEach(row => {
    const obj = {};
    headers.forEach((h, i) => obj[h] = row[i]);

    // Skip empty rows or rows missing session_id
    if (!obj.session_id) return;

    let d = obj.date;
    if (d instanceof Date) {
      d = Utilities.formatDate(d, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), "yyyy-MM-dd");
    } else if (typeof d === 'string') {
      d = d.split('T')[0];
    }

    sessions.push({
      date: d,
      sessionId: String(obj.session_id),
      rating: obj.rating || null,
      sessionNotes: obj.session_notes || '',
      warmupMode: obj.warmup_mode || null,
      warmupCount: obj.warmup_count !== '' ? Number(obj.warmup_count) : null,
      // Reconstruct the steps array containing just the goal step
      steps: [{
        stepNumber: 1,
        stepType: 'goal',
        plannedDurationSec: obj.goal_planned_duration_sec !== '' ? Number(obj.goal_planned_duration_sec) : null,
        actualDurationSec: obj.goal_actual_duration_sec !== '' ? Number(obj.goal_actual_duration_sec) : null,
        notes: ''
      }]
    });
  });

  // Sort by date descending, then by sessionId descending (newest first)
  sessions.sort((a, b) => {
    const dateA = new Date(a.date);
    const dateB = new Date(b.date);
    if (dateA.getTime() !== dateB.getTime()) return dateB - dateA;
    return String(b.sessionId).localeCompare(String(a.sessionId));
  });

  return { sessions };
}

function syncData(sessions, deletions) {
  // Serialize concurrent pushes (e.g. two devices syncing at once) so row
  // indices and appends can't interleave.
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return _syncDataLocked(sessions, deletions);
  } finally {
    lock.releaseLock();
  }
}

function _syncDataLocked(sessions, deletions) {
  if (!Array.isArray(sessions) || !Array.isArray(deletions)) {
    return { success: false, error: 'Malformed sync payload.' };
  }
  for (const session of sessions) {
    if (!session || !session.sessionId || !session.date) {
      return { success: false, error: 'Malformed session in sync payload (missing sessionId/date).' };
    }
  }

  let sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  const headers = HEADERS;

  if (!sheet) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    sheet = ss.insertSheet('Sessions');
    sheet.appendRow(headers);
  } else if (!_headersMatch(sheet)) {
    if (sheet.getLastRow() <= 1) {
      // Empty tab (or header row only): safe to write the headers.
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else {
      // Never clear a tab that contains data — surface the problem instead.
      return {
        success: false,
        error: 'The "Sessions" tab headers do not match the expected layout (' +
          headers.join(' | ') + '). Fix row 1 or start from a fresh spreadsheet; no data was changed.'
      };
    }
  }

  // 1. Process deletions
  let deletedCount = 0;
  if (deletions && deletions.length > 0) {
    const deleteSet = {};
    deletions.forEach(id => { deleteSet[String(id)] = true; });

    let data = sheet.getDataRange().getValues();
    // Loop backwards so index shifts don't affect deletion
    for (let r = data.length - 1; r >= 1; r--) {
      const sid = String(data[r][1]); // session_id is index 1
      if (deleteSet[sid]) {
        sheet.deleteRow(r + 1);
        deletedCount++;
      }
    }
  }

  // 2. Process Upserts (Save / Update)
  let savedCount = 0;
  if (sessions && sessions.length > 0) {
    let data = sheet.getDataRange().getValues();
    const sessionIdToRowIndex = {};
    for (let r = 1; r < data.length; r++) {
      const sid = String(data[r][1]); // session_id is index 1
      if (sid) {
        sessionIdToRowIndex[sid] = r + 1; // 1-indexed row number
      }
    }

    sessions.forEach(session => {
      // Find the goal step
      let planned = '';
      let actual = '';
      if (session.steps && session.steps.length > 0) {
        const goalStep = session.steps.find(st => st.stepType === 'goal');
        if (goalStep) {
          planned = goalStep.plannedDurationSec;
          actual = goalStep.actualDurationSec !== null ? goalStep.actualDurationSec : goalStep.plannedDurationSec;
        }
      }

      const rowValue = [
        session.date,
        session.sessionId,
        planned,
        actual,
        session.rating || '',
        session.sessionNotes || '',
        session.warmupMode || '',
        session.warmupCount !== null && session.warmupCount !== undefined ? session.warmupCount : ''
      ];

      const existingRow = sessionIdToRowIndex[String(session.sessionId)];
      if (existingRow) {
        // Update existing row
        sheet.getRange(existingRow, 1, 1, headers.length).setValues([rowValue]);
      } else {
        // Append new row
        sheet.appendRow(rowValue);
        // Add to our local index map
        sessionIdToRowIndex[String(session.sessionId)] = sheet.getLastRow();
      }
      savedCount++;
    });
  }

  return { success: true, saved: savedCount, deleted: deletedCount };
}

function _jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
