/* ========================================
   History — Past session management
   ======================================== */

const History = (() => {
  function formatDuration(sec) {
    if (sec == null) return '—';
    if (sec >= 3600) {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      return m > 0 ? `${h}h ${m}m` : `${h}h`;
    }
    if (sec >= 60) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return s > 0 ? `${m}m ${s}s` : `${m}m`;
    }
    return `${sec}s`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    
    // If it's already a full ISO string, just parse it. 
    // Otherwise append T12:00:00 to avoid timezone shifts for YYYY-MM-DD
    let d;
    if (dateStr.includes('T')) {
      d = new Date(dateStr);
    } else {
      d = new Date(dateStr + 'T12:00:00');
    }

    if (isNaN(d.getTime())) return dateStr;
    const year = d.getFullYear();
    if (year < 1900 || year > 2100) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function ratingClass(r) {
    if (r === 'amazing' || r >= 4) return 'good';
    if (r === 'good' || r === 3) return 'ok';
    return 'bad'; // too_hard, 1, 2
  }

  function ratingLabel(r) {
    if (r === 'amazing') return 'Amazing';
    if (r === 'good') return 'Good';
    if (r === 'too_hard') return 'Too Hard';
    const labels = { 1: 'Too Hard', 2: 'Struggled', 3: 'OK', 4: 'Good', 5: 'Great' };
    return labels[r] || r || '—';
  }

  function ratingShort(r) {
    if (r === 'amazing' || r === 5) return '🤩';
    if (r === 4) return '😊';
    if (r === 'good' || r === 3) return '🙂';
    if (r === 2) return '😟';
    if (r === 'too_hard' || r === 1) return '🥵';
    return r || '—';
  }

  function getGoalDuration(session) {
    const goal = session.steps?.find(s => s.stepType === 'goal');
    return goal ? (goal.actualDurationSec || goal.plannedDurationSec) : null;
  }

  return { formatDuration, formatDate, ratingClass, ratingLabel, ratingShort, getGoalDuration };
})();
