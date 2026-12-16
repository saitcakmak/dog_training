/* App — Main entry point & router */
const App = (() => {
  const screenRenderers = {
    dashboard: Screens.renderDashboard,
    setup: Screens.renderSetup,
    timer: Screens.renderTimer,
    complete: Screens.renderComplete,
    progress: Screens.renderProgress,
    history: Screens.renderHistory,
    settings: Screens.renderSettings,
  };

  function init() {
    // Register service worker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(e => console.warn('SW registration failed:', e));
    }

    // Nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const screen = btn.dataset.screen;
        if (screen) showScreen(screen);
      });
    });

    // Show dashboard
    showScreen('dashboard');

    // Sync on load: push queued offline changes first, then pull/merge
    const autoSync = () => {
      Sheets.syncNow().then((res) => {
        if (res && res.success) Screens.refresh();
      });
    };
    autoSync();

    // Sync when app is brought back to foreground or connectivity returns
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') autoSync();
    });
    window.addEventListener('online', autoSync);
  }

  function showScreen(name, hideNav = false) {
    // Hide all screens
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

    // Show target
    const target = document.getElementById(`screen-${name}`);
    if (target) target.classList.add('active');

    // Update nav
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    const navBtn = document.querySelector(`.nav-btn[data-screen="${name}"]`);
    if (navBtn) navBtn.classList.add('active');

    // Hide/show nav for fullscreen screens (timer, setup, complete)
    const nav = document.getElementById('bottom-nav');
    if (hideNav || name === 'timer' || name === 'complete' || name === 'setup') {
      nav.classList.add('hidden');
    } else {
      nav.classList.remove('hidden');
    }

    // Render
    if (screenRenderers[name]) screenRenderers[name]();

    // Scroll to top
    document.getElementById('screen-container').scrollTop = 0;
  }

  // Init on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { showScreen, init };
})();
