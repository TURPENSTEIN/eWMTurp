'use strict';

/* Reliable custom-word pool and keyboard entry; core trial/scoring logic is untouched. */
(function () {
  var STORE = 'custom-images';
  var KEY = 'custom-words-v1';
  var words = [];
  var wordsReady = Promise.resolve();

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      var request = indexedDB.open('ewmturp', 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function readSavedWords() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        request.onsuccess = function () {
          var data = request.result || {};
          words = Array.isArray(data.words) ? data.words.map(normalize).filter(Boolean).slice(0, 50) : [];
          var poolSelect = document.getElementById('cw-source');
          // Stored selection is only a fallback. Never overwrite what the user
          // has selected in the visible control during the current page session.
          if (poolSelect && !poolSelect.dataset.userChanged) poolSelect.value = data.mode === 'exclusive' ? 'exclusive' : 'mix';
          resolve(words);
        };
        request.onerror = function () { reject(request.error); };
      });
    }).catch(function (error) {
      console.warn('[CustomWords] Could not load saved words:', error);
      words = [];
      return words;
    });
  }

  function normalize(value) {
    return String(value == null ? '' : value).trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 24);
  }

  function currentWords() {
    // Prefer the live module list even when empty; an empty current list must
    // never fall back to stale data from an earlier session.
    if (window.SessionCustomWords && typeof window.SessionCustomWords.list === 'function') {
      return window.SessionCustomWords.list().map(normalize).filter(Boolean);
    }
    return words.slice();
  }

  function setMessage(message) {
    var note = document.getElementById('custom-words-note');
    if (note) note.textContent = message;
  }

  function addTypedWord(input) {
    var api = window.SessionCustomWords;
    if (!api || typeof api.add !== 'function') {
      // Retry the save read once, then use the API. Do not lose the typed text.
      wordsReady.then(function () {
        if (window.SessionCustomWords && window.SessionCustomWords.add(input.value)) {
          input.value = '';
          input.focus();
          setMessage('Word added. Press Enter to add another.');
          syncLiveWords();
        } else if (!window.SessionCustomWords) {
          setMessage('Word list failed to initialize. Please reload and try again.');
        }
      });
      return;
    }
    if (api.add(input.value)) {
      input.value = '';
      input.focus();
      setMessage('Word added. Press Enter to add another.');
      syncLiveWords();
    }
  }

  function syncLiveWords() {
    words = currentWords();
    window.__sessionCustomAudioWords = words.slice();
    saveWords();
  }

  function saveWords() {
    var source = document.getElementById('cw-source');
    var frequency = document.getElementById('cw-freq');
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({ words: currentWords(), mode: source?.value === 'exclusive' ? 'exclusive' : 'mix', freq: Number(frequency?.value || 50) }, KEY);
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function (error) { console.warn('[CustomWords] Could not persist changes:', error); });
  }

  function installEnterCapture() {
    if (window.__customWordEnterCaptureInstalled) return;
    window.__customWordEnterCaptureInstalled = true;
    // App's window capture handler calls stopPropagation for Enter. A listener
    // on that same target still receives the event; a target-level listener does not.
    window.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
      var input = document.getElementById('inp-custom-word');
      if (!input || event.target !== input) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      addTypedWord(input);
    }, true);
  }

  function installPoolWrapper() {
    if (!window.GameEngine) return;
    var proto = GameEngine.prototype;
    if (!proto || typeof proto.generateBlock !== 'function' || proto.generateBlock.__verifiedCustomAudioPool) return;
    var original = proto.generateBlock;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      var toggle = document.getElementById('chk-custom-words');
      var selectedMode = document.getElementById('cw-source')?.value || 'mix';
      var custom = toggle && toggle.checked ? currentWords() : [];
      if (!custom.length || !this.activeStimuli.includes('aud')) return result;

      var pool;
      if (selectedMode === 'exclusive') {
        // Never allow the built-in words to leak into exclusive/custom-only.
        pool = Array.from(new Set(custom));
      } else {
        pool = Array.from(new Set((window.AFFECTIVE_AUDIO_WORDS || []).concat(custom)));
      }
      if (!pool.length) return result;

      var settings = this.getSettings();
      var sequence = this.genSequence(pool.length, this.kSeq, settings.matchRate, settings.interference / 100);
      this.trials.forEach(function (trial, index) {
        if (sequence[index] !== undefined) {
          trial.aud = sequence[index];
          trial.audWord = pool[sequence[index]];
        }
      });
      return result;
    };
    wrapped.__verifiedCustomAudioPool = true;
    proto.generateBlock = wrapped;
  }

  function installStartBarrier() {
    var app = window.App;
    if (!app || app.__verifiedCustomAudioStartBarrier) return;
    app.__verifiedCustomAudioStartBarrier = true;
    var originalStart = app.startSession.bind(app);
    app.startSession = async function (options) {
      await wordsReady;
      words = currentWords();
      window.__sessionCustomAudioWords = words.slice();
      installPoolWrapper();
      return originalStart(options);
    };
  }

  function installBlockPreparation() {
    var app = window.App;
    if (!app || app.__verifiedCustomAudioBlockPreparation) return;
    app.__verifiedCustomAudioBlockPreparation = true;
    app.startBlock = async function () {
      if (this.__customAudioBlockPreparing) return this.__customAudioBlockPreparing;
      var controller = this;
      this.__customAudioBlockPreparing = (async function () {
        await wordsReady;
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
        controller.updateHUD();
        controller.updateLevelHUD();
        controller.runTrial();
      })().catch(function (error) {
        console.warn('[CustomWords] Audio preload failed; continuing with fallback playback.', error);
        if (controller.engine.isRunning && !controller.engine.isPaused) {
          controller.updateHUD(); controller.updateLevelHUD(); controller.runTrial();
        }
      }).finally(function () { controller.__customAudioBlockPreparing = null; });
      return this.__customAudioBlockPreparing;
    };
  }

  function installVoicePreview() {
    var select = document.getElementById('sel-voice');
    if (!select || document.getElementById('btn-preview-voice')) return;
    var row = select.closest('.control-row');
    if (!row) return;
    var group = document.createElement('div'); group.className = 'voice-preview-row';
    select.parentNode.insertBefore(group, select); group.appendChild(select);
    var button = document.createElement('button'); button.id = 'btn-preview-voice'; button.type = 'button'; button.className = 'btn btn-secondary'; button.textContent = 'Preview voice';
    button.addEventListener('click', function () {
      if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
      var utterance = new SpeechSynthesisUtterance('This is a preview of the selected voice.');
      var voice = window.App?.engine?.voices?.[select.value]; if (voice) utterance.voice = voice;
      utterance.pitch = Number(document.getElementById('rng-pitch')?.value) || 1;
      utterance.rate = Number(document.getElementById('rng-rate')?.value) || 1;
      utterance.lang = voice?.lang || 'en-US';
      speechSynthesis.cancel(); speechSynthesis.speak(utterance);
    });
    group.appendChild(button);
  }

  function installGridRange() {
    var range = document.getElementById('rng-grid-scale');
    if (!range) return;
    range.max = '220';
    var hint = range.closest('.control-row')?.querySelector('.control-label small');
    if (hint) hint.textContent = 'Resize the complete grid and images to fit your screen.';
  }

  function initialize() {
    installEnterCapture();
    wordsReady = readSavedWords();
    wordsReady.then(function () {
      window.__sessionCustomAudioWords = currentWords();
      installPoolWrapper();
    });
    installStartBarrier();
    installBlockPreparation();
    installVoicePreview();
    installGridRange();

    var source = document.getElementById('cw-source');
    if (source) source.addEventListener('change', function () { mode = source.value === 'exclusive' ? 'exclusive' : 'mix'; saveWords(); });
    document.addEventListener('click', function (event) {
      if (!event.target || !event.target.closest) return;
      if (event.target.closest('#btn-add-custom-word, #btn-clear-custom-words, .custom-word-chip button')) {
        setTimeout(function () { words = currentWords(); window.__sessionCustomAudioWords = words.slice(); saveWords(); }, 0);
      }
    }, true);
    var clear = document.getElementById('btn-clear-custom-words');
    if (clear) clear.addEventListener('click', function () { words = []; window.__sessionCustomAudioWords = []; saveWords(); });
    // DOMContentLoaded may run before App.init() depending on which script is
    // loaded; retry after startup but keep guards to avoid wrapping twice.
    setTimeout(function () { installStartBarrier(); installBlockPreparation(); installPoolWrapper(); }, 0);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
