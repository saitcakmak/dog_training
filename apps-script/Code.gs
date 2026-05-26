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

function getSessions() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  if (!sheet) return { sessions: [] };

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { sessions: [] };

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
  let sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sessions');
  const headers = [
    'date', 'session_id', 'goal_planned_duration_sec', 'goal_actual_duration_sec',
    'rating', 'session_notes', 'warmup_mode', 'warmup_count'
  ];

  if (!sheet) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    sheet = ss.insertSheet('Sessions');
    sheet.appendRow(headers);
  }

  // Ensure headers exist and match the simplified format
  const range = sheet.getRange(1, 1, 1, headers.length);
  const currentHeaders = range.getValues()[0];
  let headersMatch = true;
  for (let i = 0; i < headers.length; i++) {
    if (currentHeaders[i] !== headers[i]) {
      headersMatch = false;
      break;
    }
  }
  if (!headersMatch) {
    // Auto-migrate by rewriting headers
    sheet.clear();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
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
