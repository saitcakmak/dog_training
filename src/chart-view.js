/* ========================================
   Chart View — Progress visualization
   ======================================== */

const ChartView = (() => {
  let _chart = null;

  function render(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    const data = Sheets.getGoalDurationSeries();
    if (_chart) { _chart.destroy(); _chart = null; }
    if (data.length === 0) { canvas.style.display = 'none'; return; }
    canvas.style.display = 'block';

    const labels = data.map(d => {
      const date = new Date(d.date + 'T12:00:00');
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    });
    const durations = data.map(d => d.duration);
    const colors = data.map(d => _ratingColor(d.rating));

    try {
      _chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Goal Duration',
          data: durations,
          borderColor: '#6c63ff',
          backgroundColor: 'rgba(108, 99, 255, 0.1)',
          borderWidth: 2,
          pointBackgroundColor: colors,
          pointBorderColor: colors,
          pointRadius: 6,
          pointHoverRadius: 9,
          tension: 0.3,
          fill: true,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        aspectRatio: 1.6,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1e1e35',
            titleColor: '#e8e8f0',
            bodyColor: '#9090b0',
            borderColor: '#2a2a4a',
            borderWidth: 1,
            cornerRadius: 8,
            padding: 12,
            callbacks: {
              label: (item) => {
                const d = data[item.dataIndex];
                const rLabel = History.ratingLabel(d.rating);
                return `${_fmtDur(d.duration)} • Rating: ${rLabel}`;
              },
            },
          },
        },
        scales: {
          x: { ticks: { color: '#606080', font: { size: 11 } }, grid: { color: 'rgba(42,42,74,0.5)' } },
          y: {
            beginAtZero: true,
            ticks: { color: '#606080', font: { size: 11 }, callback: v => _fmtDur(v) },
            grid: { color: 'rgba(42,42,74,0.5)' },
          },
        },
      },
      });
    } catch (e) {
      // Chart failure must not break the rest of the Progress screen
      console.warn('Chart render failed:', e);
      canvas.style.display = 'none';
      _chart = null;
    }
  }

  function _ratingColor(r) {
    if (r === 'amazing' || r >= 4) return '#4ade80';
    if (r === 'good' || r === 3) return '#fbbf24';
    if (r === 'too_hard' || r >= 1) return '#f87171';
    return '#6c63ff';
  }

  function _fmtDur(sec) {
    if (sec >= 60) { const m = Math.floor(sec/60); const s = sec%60; return s ? `${m}m${s}s` : `${m}m`; }
    return `${sec}s`;
  }

  return { render };
})();
