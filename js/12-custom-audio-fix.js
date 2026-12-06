'use strict';

/* Fix custom-word persistence, Enter handling, and exclusive-pool sequencing. */
(function () {
  var WORD_KEY = 'custom-words-v1';
  var words = [];
  var mode = 'mix';
  var ready = Promise.resolve();
  var installedPool = false;

  function openWordStore() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      var request = indexedDB.open('ewmturp', 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains('custom-images')) request.result.createObjectStore('custom-images');
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }
  function readWords() {
    return openWordStore().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction('custom-images', 'readonly').objectStore('custom-images').get(WORD_KEY);
        req.onsuccess = function () {
          var saved = req.result || {};
          words = Array.isArray(saved.words) ? saved.words.slice(0, 50).map(function (w) { return String(w).trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 24); }).filter(Boolean) : [];
          mode = saved.mode === 'exclusive' ? 'exclusive' : 'mix';
          var source = document.getElementById('cw-source');
          if (source) source.value = mode;
          resolve(words);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function (error) { console.warn('[CustomWords] Could not load saved words:', error); words = []; return words; });
  }
  function getCurrentWords() {
    if (window.SessionCustomWords && typeof window.SessionCustomWords.list === 'function') {
      var live = window.SessionCustomWords.list();
      if (Array.isArray(live) && live.length) return live.map(function (w) { return String(w).trim().toUpperCase(); });
    }
    return words.slice();
  }
  function setNote(text) {
    var note = document.getElementById('custom-words-note');
    if (note) note.textContent = text;
  }
  function addFromInput(input) {
    if (!input) return;
    var api = window.SessionCustomWords;
    if (!api || typeof api.add !== 'function') { setNote('Word list is still loading. Please try Enter again in a moment.'); return; }
    var value = input.value;
    if (api.add(value)) {
      input.value = '';
      input.focus();
      words = api.list();
      setNote('Word added. Press Enter to add another.');
      saveWords();
    }
  }
  function saveWords() {
    var source = document.getElementById('cw-source');
    var frequency = document.getElementById('cw-freq');
    return openWordStore().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('custom-images', 'readwrite');
        tx.objectStore('custom-images').put({ words: getCurrentWords(), mode: source?.value === 'exclusive' ? 'exclusive' : 'mix', freq: Number(frequency?.value || 50) }, WORD_KEY);
        tx.oncomplete = resolve; tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function (error) { console.warn('[CustomWords] Could not save words:', error); });
  }
  function installKeyboardAdd() {
    // The existing app's window-capture listener stops propagation before the
    // input receives keydown. Another listener on that same window still runs;
    // handle Enter here, after the app's listener, without relying on target bubbling.
    window.addEventListener('keydown', function (event) {
      var target = event.target;
      if (!target || target.id !== 'inp-custom-word' || event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      addFromInput(target);
    }, true);
  }
  function installPoolWrapper() {
    if (!window.GameEngine || GameEngine.prototype.generateBlock.__verifiedCustomAudioPool) return;
    var original = GameEngine.prototype.generateBlock;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      var enabled = !!document.getElementById('chk-custom-words')?.checked;
      var selectedMode = document.getElementById('cw-source')?.value || mode;
      var custom = enabled ? getCurrentWords() : [];
      if (!custom.length || !this.activeStimuli.includes('aud')) return result;
      // Exclusive selection must never silently inherit the default pool.
      var pool = selectedMode === 'exclusive'
        ? Array.from(new Set(custom))
        : Array.from(new Set((window.AFFECTIVE_AUDIO_WORDS || []).concat(custom)));
      if (!pool.length) return result;
      var settings = this.getSettings();
      var seq = this.genSequence(pool.length, this.kSeq, settings.matchRate, settings.interference / 100);
      this.trials.forEach(function (trial, i) {
        if (seq[i] !== undefined) { trial.aud = seq[i]; trial.audWord = pool[seq[i]]; }
      });
      return result;
    };
    wrapped.__verifiedCustomAudioPool = true;
    GameEngine.prototype.generateBlock = wrapped;
    installedPool = true;
  }
  function installStartBarrier() {
    var app = window.App;
    if (!app || app.__verifiedCustomAudioBarrier) return;
    app.__verifiedCustomAudioBarrier = true;
    var originalStart = app.startSession.bind(app);
    app.startSession = async function (options) {
      await ready;
      words = getCurrentWords();
      var source = document.getElementById('cw-source');
      if (source) mode = source.value === 'exclusive' ? 'exclusive' : 'mix';
      installPoolWrapper();
      return originalStart(options);
    };
  }
  function installBlockPreparation() {
    var app = window.App;
    if (!app || app.__verifiedCustomAudioBlockStart) return;
    app.__verifiedCustomAudioBlockStart = true;
    app.startBlock = async function () {
      if (this.__verifiedAudioPreparing) return this.__verifiedAudioPreparing;
      var controller = this;
      this.__verifiedAudioPreparing = (async function () {
        await ready;
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.engine._blockScored = false;
        controller.engine.generateBlock();
        if (controller.engine.activeStimuli.includes('aud')) {
          var uniqueWords = Array.from(new Set(controller.engine.trials.map(function (trial) { return trial.audWord; }).filter(Boolean)));
          await Promise.all(uniqueWords.map(function (word) {
            var url = AudioEngine.getAudioUrl(word);
            if (!url || AudioEngine.bufferCache.has(url)) return Promise.resolve();
            return AudioEngine.loadAudioBuffer(url).catch(function () { return null; });
          }));
        }
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.updateHUD(); controller.updateLevelHUD(); controller.runTrial();
      })().catch(function (error) {
        console.warn('[CustomWords] Audio preload failed; continuing with fallback playback.', error);
        if (controller.engine.isRunning && !controller.engine.isPaused) { controller.updateHUD(); controller.updateLevelHUD(); controller.runTrial(); }
      }).finally(function () { controller.__verifiedAudioPreparing = null; });
      return this.__verifiedAudioPreparing;
    };
  }
  function install() {
    installKeyboardAdd();
    ready = readWords();
    ready.then(function () { if (window.SessionCustomWords) words = window.SessionCustomWords.list(); installPoolWrapper(); });
    // App.init is registered earlier for DOMContentLoaded; defer wrapping until it exists.
    setTimeout(function () { installStartBarrier(); installBlockPreparation(); installPoolWrapper(); }, 0);
    document.addEventListener('change', function (event) {
      if (event.target && event.target.id === 'cw-source') { mode = event.target.value === 'exclusive' ? 'exclusive' : 'mix'; saveWords(); }
    });
    document.addEventListener('click', function (event) {
      if (event.target && event.target.closest) {
        if (event.target.closest('#btn-add-custom-word')) setTimeout(function () { words = getCurrentWords(); saveWords(); }, 0);
        if (event.target.closest('#btn-clear-custom-words, .custom-word-chip button')) setTimeout(function () { words = getCurrentWords(); saveWords(); }, 0);
      }
    }, true);
    document.getElementById('btn-clear-custom-words')?.addEventListener('click', function () { words = []; saveWords(); });
    // App and the earlier enhancement script may finish their DOM-ready work
    // before this installer runs; retry once all startup listeners have run.
    document.addEventListener('DOMContentLoaded', function () { installStartBarrier(); installBlockPreparation(); installPoolWrapper(); }, { once: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true }); else install();
})();
