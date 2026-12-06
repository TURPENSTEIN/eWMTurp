(function () {
  function appendAudioImprovements() {
    var marker = document.querySelector('script[src="./js/10-custom-words.js"]');
    if (!marker || document.querySelector('script[src="./js/11-session-audio.js"]')) return;
    var script = document.createElement('script'); script.src = './js/11-session-audio.js'; marker.insertAdjacentElement('afterend', script);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', appendAudioImprovements, { once: true }); else appendAudioImprovements();
})();
