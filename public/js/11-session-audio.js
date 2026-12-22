'use strict';

/* Make word playback deterministic at stimulus onset and pre-cache each block. */
(function () {
  if (!window.AudioEngine || AudioEngine.__timedPlaybackPatch) return;
  AudioEngine.__timedPlaybackPatch = true;
  var originalLoad = AudioEngine.loadAudioBuffer.bind(AudioEngine);
  var missing = new Set();
  var request = 0;

  AudioEngine.loadAudioBuffer = async function (url) {
    if (missing.has(url)) return null;
    var result = await originalLoad(url);
    if (!result) missing.add(url);
    return result;
  };

  var originalStop = AudioEngine.stopAll.bind(AudioEngine);
  AudioEngine.speak = function (value) {
    var word = String(value == null ? '' : value).trim();
    if (!word) return null;
    var url = this.getAudioUrl(word);
    var buffer = url && this.bufferCache.get(url);
    if (buffer) {
      var pan = this.dichoticEnabled ? this.getNextDichoticPan() : 0;
      return this.playBuffer(buffer, pan, { volume: 0.72 });
    }
    if (this.dichoticEnabled) return this.playDichoticFallback(word, this.getNextDichoticPan());
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return null;
    try {
      var utterance = new SpeechSynthesisUtterance(word);
      var voice = this.preferredVoice || this.rankedVoices()[0] || null;
      if (voice) utterance.voice = voice;
      utterance.pitch = Number(this.voicePitch) || 1;
      utterance.rate = Number(this.voiceRate) || 1;
      utterance.volume = 1;
      utterance.lang = (voice && voice.lang) || 'en-US';
      var token = ++request;
      speechSynthesis.cancel();
      // Do not wait on a fetch in the trial path. A single event-loop yield
      // avoids browser speech queue reset races after cancel().
      setTimeout(function () { if (token === request) { try { speechSynthesis.speak(utterance); } catch (e) {} } }, 0);
    } catch (error) { console.warn('[AudioEngine] Speech playback failed:', error); }
    return null;
  };
  AudioEngine.stopAll = function () {
    request++;
    originalStop();
  };

  function preloadBlock(engine) {
    if (!engine.activeStimuli.includes('aud')) return Promise.resolve();
    var words = Array.from(new Set(engine.trials.map(function (trial) { return trial.audWord; }).filter(Boolean)));
    return Promise.all(words.map(function (word) {
      var url = AudioEngine.getAudioUrl(word);
      if (!url || AudioEngine.bufferCache.has(url) || missing.has(url)) return Promise.resolve();
      return AudioEngine.loadAudioBuffer(url).catch(function () { return null; });
    }));
  }

  function installBlockGate() {
    var app = window.App;
    if (!app || app.__audioBlockGate) return;
    app.__audioBlockGate = true;
    app.startBlock = async function () {
      if (this.__audioPreparing) return this.__audioPreparing;
      var controller = this;
      this.__audioPreparing = (async function () {
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.engine._blockScored = false;
        controller.engine.generateBlock();
        await preloadBlock(controller.engine);
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.updateHUD();
        controller.updateLevelHUD();
        controller.runTrial();
      })().catch(function (error) {
        console.warn('[ATTENTIONAL SHIELD] Audio preloading failed; continuing with available playback.', error);
        if (controller.engine.isRunning && !controller.engine.isPaused) {
          controller.updateHUD(); controller.updateLevelHUD(); controller.runTrial();
        }
      }).finally(function () { controller.__audioPreparing = null; });
      return this.__audioPreparing;
    };
  }

  function gateCustomStorage() {
    var app = window.App;
    if (!app || app.__audioStorageGate) return;
    app.__audioStorageGate = true;
    var originalStart = app.startSession.bind(app);
    app.startSession = async function (options) {
      try {
        var open = await new Promise(function (resolve, reject) {
          var req = indexedDB.open('ewmturp', 1);
          req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains('custom-images')) req.result.createObjectStore('custom-images'); };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { reject(req.error); };
        });
        var stored = await new Promise(function (resolve, reject) {
          var req = open.transaction('custom-images', 'readonly').objectStore('custom-images').get('custom-words-v1');
          req.onsuccess = function () { resolve(req.result || {}); };
          req.onerror = function () { reject(req.error); };
        });
        window.__sessionCustomAudioWords = Array.isArray(stored.words) ? stored.words.slice() : [];
        var control = document.getElementById('chk-custom-words');
        if (control && control.checked) {
          var poolSelect = document.getElementById('cw-source');
          if (poolSelect) poolSelect.value = stored.mode === 'exclusive' ? 'exclusive' : 'mix';
        }
      } catch (e) { window.__sessionCustomAudioWords = []; }
      return originalStart(options);
    };
    // Ensure an add/remove performed after page init is included in the live
    // block selection; storage remains the single source of truth.
    document.addEventListener('click', function (event) {
      if (event.target && event.target.closest && event.target.closest('#btn-add-custom-word')) {
        setTimeout(function () {
          var api = window.SessionCustomWords;
          if (api && typeof api.list === 'function') window.__sessionCustomAudioWords = api.list();
        }, 0);
      }
    }, true);
    document.addEventListener('click', function (event) {
      if (event.target && event.target.closest && event.target.closest('.custom-word-chip button')) {
        setTimeout(function () { var api = window.SessionCustomWords; if (api) window.__sessionCustomAudioWords = api.list(); }, 0);
      }
    }, true);
    document.getElementById('btn-clear-custom-words')?.addEventListener('click', function () { window.__sessionCustomAudioWords = []; });
  }

  function installCustomPoolGate() {
    if (!window.GameEngine || GameEngine.prototype.generateBlock.__audioCustomPoolGate) return;
    var oldGenerate = GameEngine.prototype.generateBlock;
    var wrapped = function () {
      var result = oldGenerate.apply(this, arguments);
      var checkbox = document.getElementById('chk-custom-words');
      var custom = checkbox && checkbox.checked ? (window.__sessionCustomAudioWords || []) : [];
      if (!custom.length || !this.activeStimuli.includes('aud')) return result;
      var mode = document.getElementById('cw-source')?.value || 'mix';
      var base = (window.AFFECTIVE_AUDIO_WORDS || []).slice();
      // Custom-only means exactly that: the audio sequence and its N-back
      // matches are generated against the user's unique vocabulary.
      var pool = mode === 'exclusive' ? Array.from(new Set(custom)) : Array.from(new Set(base.concat(custom)));
      if (!pool.length) return result;
      var settings = this.getSettings();
      var seq = this.genSequence(pool.length, this.kSeq, settings.matchRate, settings.interference / 100);
      this.trials.forEach(function (trial, index) { if (seq[index] !== undefined) { trial.aud = seq[index]; trial.audWord = pool[seq[index]]; } });
      return result;
    };
    wrapped.__audioCustomPoolGate = true;
    GameEngine.prototype.generateBlock = wrapped;
  }

  function installEnterWordCapture() {
    var input = document.getElementById('inp-custom-word');
    if (!input || input.dataset.enterCaptureInstalled) return;
    input.dataset.enterCaptureInstalled = '1';
    input.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault(); event.stopImmediatePropagation();
      var api = window.SessionCustomWords;
      if (api && api.add(input.value)) { input.value = ''; input.focus(); setTimeout(function () { window.__sessionCustomAudioWords = api.list(); }, 0); }
    }, true);
  }

  function installVoicePreview() {
    var select = document.getElementById('sel-voice');
    if (!select || document.getElementById('btn-preview-voice')) return;
    var row = select.closest('.control-row'); if (!row) return;
    var group = document.createElement('div'); group.className = 'voice-preview-row'; select.parentNode.insertBefore(group, select); group.appendChild(select);
    var button = document.createElement('button'); button.id = 'btn-preview-voice'; button.type = 'button'; button.className = 'btn btn-secondary'; button.textContent = 'Preview voice';
    button.addEventListener('click', function () {
      if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
      var utterance = new SpeechSynthesisUtterance('This is a preview of the selected voice.');
      var voice = window.App?.engine?.voices?.[select.value]; if (voice) utterance.voice = voice;
      utterance.pitch = Number(document.getElementById('rng-pitch')?.value) || 1;
      utterance.rate = Number(document.getElementById('rng-rate')?.value) || 1;
      utterance.lang = (voice && voice.lang) || 'en-US'; speechSynthesis.cancel(); speechSynthesis.speak(utterance);
    });
    group.appendChild(button);
  }
  function installGridRange() {
    var range = document.getElementById('rng-grid-scale');
    if (range) { range.max = '220'; var hint = range.closest('.control-row')?.querySelector('.control-label small'); if (hint) hint.textContent = 'Resize the complete grid and images to fit your display.'; }
  }

  function start() {
    patchAudioTiming();
    installBlockGate();
    gateCustomStorage();
    installCustomPoolGate();
    installEnterWordCapture();
    installVoicePreview();
    installGridRange();
    // The setup script itself is installed after the first page script; run a
    // second pass after App.init() to guarantee methods exist before wrapping.
    setTimeout(function () { installBlockGate(); gateCustomStorage(); installCustomPoolGate(); }, 0);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
