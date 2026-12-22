(function () {
  function ready() {
    var prompt = document.getElementById('inter-msg');
    if (prompt && !prompt.dataset.ddgClickFallback) {
      prompt.dataset.ddgClickFallback = '1';
      prompt.setAttribute('role', 'button');
      prompt.setAttribute('tabindex', '0');
      prompt.setAttribute('aria-label', 'Continue to next trial');
      var continueSession = function () {
        var app = window.App;
        if (!prompt.textContent.toUpperCase().includes('PRESS SPACE') || !app || !app.engine || !app.engine.isRunning || app.engine.isPaused || !app.engine.getSettings().tally || app.engine.isTrialActive) return;
        prompt.classList.remove('active');
        app.advanceTally();
      };
      prompt.addEventListener('click', continueSession);
      prompt.addEventListener('keydown', function (event) { if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); continueSession(); } });
      // Space is explicitly prevented only while the tally prompt is active,
      // then routed to the training action rather than browser chrome.
      window.addEventListener('keydown', function (event) {
        if ((event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') && prompt.classList.contains('active') && prompt.textContent.toUpperCase().includes('PRESS SPACE')) {
          event.preventDefault(); event.stopPropagation(); continueSession();
        }
      }, true);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();
})();
