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
 *   date | session_id | step_number | step_type | planned_duration_sec | actual_duration_sec | step_notes | session_rating | session_notes | warmup_mode | warmup_count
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

  if (action === 'saveSessions') {
    const result = saveSessions(body.sessions);
    return _jsonResponse(result);
  }

  return _jsonResponse({ error: 'Unknown action' });
}

function getSessions() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  if (!sheet) return { sessions: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { sessions: [] };

  const headers = data[0];
  const rows = data.slice(1);

  // Group rows by session_id
  const sessionMap = {};
  rows.forEach(row => {
    const obj = {};
    headers.forEach((h, i) => obj[h] = row[i]);

    const sid = obj.session_id;
    if (!sessionMap[sid]) {
      let d = obj.date;
      if (d instanceof Date) {
        d = Utilities.formatDate(d, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), "yyyy-MM-dd");
      } else if (typeof d === 'string') {
        d = d.split('T')[0];
      }

      sessionMap[sid] = {
        date: d,
        sessionId: sid,
        rating: obj.session_rating || null,
        sessionNotes: obj.session_notes || '',
        warmupMode: obj.warmup_mode || null,
        warmupCount: obj.warmup_count || null,
        steps: [],
      };
    }

    sessionMap[sid].steps.push({
      stepNumber: obj.step_number,
      stepType: obj.step_type,
      plannedDurationSec: obj.planned_duration_sec,
      actualDurationSec: obj.actual_duration_sec,
      notes: obj.step_notes || '',
    });
  });

  const sessions = Object.values(sessionMap).sort((a, b) => {
    // Robust date sorting (handles both Date objects and strings)
    const dateA = new Date(a.date);
    const dateB = new Date(b.date);
    if (dateA.getTime() !== dateB.getTime()) return dateB - dateA;
    // Secondary sort by sessionId if dates are same
    return String(b.sessionId).localeCompare(String(a.sessionId));
  });

  return { sessions };
}

function saveSessions(sessions) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  if (!sheet) {
    // Create the sheet with headers
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const newSheet = ss.insertSheet('Sessions');
    newSheet.appendRow([
      'date', 'session_id', 'step_number', 'step_type',
      'planned_duration_sec', 'actual_duration_sec', 'step_notes',
      'session_rating', 'session_notes', 'warmup_mode', 'warmup_count'
    ]);
    return _saveToSheet(newSheet, sessions);
  }
  return _saveToSheet(sheet, sessions);
}

function _saveToSheet(sheet, sessions) {
  let count = 0;
  sessions.forEach(session => {
    (session.steps || []).forEach((step, i) => {
      sheet.appendRow([
        session.date,
        session.sessionId,
        step.stepNumber,
        step.stepType,
        step.plannedDurationSec,
        step.actualDurationSec,
        step.notes || '',
        i === 0 ? (session.rating || '') : '',
        i === 0 ? (session.sessionNotes || '') : '',
        i === 0 ? (session.warmupMode || '') : '',
        i === 0 ? (session.warmupCount || '') : '',
      ]);
    });
    count++;
  });
  return { success: true, saved: count };
}

function _jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
