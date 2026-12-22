'use strict';

/* Custom word entry (Enter key + button), panel visibility, pool mixing, and block audio pre-caching. */
(function () {
  var MAX_WORDS = 50;
  var MAX_WORD_LENGTH = 24;
  var DB_NAME = 'ewmturp';
  var STORE_NAME = 'custom-images';
  var words = [];
  var wordsReady = Promise.resolve();
  var missingAudio = new Set();

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      var request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function readSavedWords() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get('custom-words-v1');
        request.onsuccess = function () {
          var stored = request.result || {};
          words = Array.isArray(stored.words) ? stored.words.map(normalizeWord).filter(Boolean).slice(0, MAX_WORDS) : [];
          var source = document.getElementById('cw-source');
          var frequency = document.getElementById('cw-freq');
          var frequencyDisplay = document.getElementById('cw-freq-disp');
          if (source) source.value = stored.mode === 'exclusive' ? 'exclusive' : 'mix';
          if (frequency) frequency.value = Number.isFinite(stored.freq) ? String(stored.freq) : '50';
          if (frequencyDisplay && frequency) frequencyDisplay.textContent = frequency.value + '%';
          resolve();
        };
        request.onerror = function () { reject(request.error); };
      });
    }).catch(function () { words = []; });
  }

  function saveWords() {
    var source = document.getElementById('cw-source');
    var frequency = document.getElementById('cw-freq');
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({
          words: words.slice(),
          mode: source && source.value === 'exclusive' ? 'exclusive' : 'mix',
          freq: Number(frequency && frequency.value ? frequency.value : 50)
        }, 'custom-words-v1');
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function (error) { console.warn('[CustomWords] Could not save words:', error); });
  }

  function normalizeWord(value) {
    return String(value == null ? '' : value).trim().replace(/\s+/g, ' ').toUpperCase().slice(0, MAX_WORD_LENGTH);
  }

  function isEnabled() {
    return !!document.getElementById('chk-custom-words')?.checked;
  }

  function syncPanelVisibility() {
    var panel = document.getElementById('custom-words-panel');
    if (panel) panel.hidden = !isEnabled();
  }

  function renderWords(message) {
    syncPanelVisibility();
    var list = document.getElementById('list-custom-words');
    var count = document.getElementById('custom-words-count');
    var note = document.getElementById('custom-words-note');
    if (list) {
      list.replaceChildren();
      words.forEach(function (word) {
        var chip = document.createElement('span');
        chip.className = 'custom-word-chip';
        chip.appendChild(document.createTextNode(word));
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', 'Remove ' + word);
        remove.addEventListener('click', function () {
          words = words.filter(function (entry) { return entry !== word; });
          renderWords();
          saveWords();
        });
        chip.appendChild(remove);
        list.appendChild(chip);
      });
    }
    if (count) count.textContent = words.length + (words.length === 1 ? ' word' : ' words') + ' saved';
    if (note) {
      note.textContent = message || (
        !words.length
          ? 'Type a word and press Enter to add it.'
          : isEnabled()
            ? 'Custom words are active for this session. Press Enter to add more.'
            : 'Words are saved. Enable Custom Audio Words to use them.'
      );
    }
  }

  function addWord(value) {
    var word = normalizeWord(value);
    var message = '';
    if (!word) message = 'Type a word first.';
    else if (!/^[A-Z0-9 '\-]{1,24}$/.test(word)) message = 'Use letters, numbers, spaces, apostrophes, or hyphens.';
    else if (words.includes(word)) message = 'That word is already in your list.';
    else if (words.length >= MAX_WORDS) message = 'Your list is full (50 words).';
    else {
      words.push(word);
      renderWords('Added "' + word + '". Press Enter to add another.');
      saveWords();
      return true;
    }
    renderWords(message);
    return false;
  }

  function clearWords() {
    words = [];
    renderWords('Cleared custom words.');
    saveWords();
  }

  window.SessionCustomWords = {
    add: addWord,
    list: function () { return words.slice(); },
    clear: clearWords
  };

  function installCustomWordControls() {
    var input = document.getElementById('inp-custom-word');
    var add = document.getElementById('btn-add-custom-word');
    var clear = document.getElementById('btn-clear-custom-words');
    var toggle = document.getElementById('chk-custom-words');

    var submit = function () {
      if (!input) return;
      if (addWord(input.value)) input.value = '';
      input.focus();
    };

    if (add && !add.dataset.cwBound) {
      add.dataset.cwBound = '1';
      add.addEventListener('click', submit);
    }
    if (input && !input.dataset.cwBound) {
      input.dataset.cwBound = '1';
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          submit();
        }
      });
    }
    if (clear && !clear.dataset.cwBound) {
      clear.dataset.cwBound = '1';
      clear.addEventListener('click', clearWords);
    }
    if (toggle && !toggle.dataset.cwBound) {
      toggle.dataset.cwBound = '1';
      toggle.addEventListener('change', function () {
        renderWords();
        if (window.App && typeof window.App.saveSettings === 'function') window.App.saveSettings();
      });
    }
    ['cw-source', 'cw-freq'].forEach(function (id) {
      var control = document.getElementById(id);
      if (control && !control.dataset.cwBound) {
        control.dataset.cwBound = '1';
        control.addEventListener('change', function () { saveWords(); renderWords(); });
      }
    });
    var frequency = document.getElementById('cw-freq');
    var display = document.getElementById('cw-freq-disp');
    if (frequency && display && !frequency.dataset.cwInputBound) {
      frequency.dataset.cwInputBound = '1';
      frequency.addEventListener('input', function () { display.textContent = frequency.value + '%'; });
    }
    renderWords();
  }

  function buildMixedWordPool(customWords, generalWords, sharePct) {
    var uniqueCustom = Array.from(new Set(customWords));
    var customSet = new Set(uniqueCustom);
    var uniqueGeneral = Array.from(new Set(generalWords)).filter(function (w) { return !customSet.has(w); });

    if (!uniqueCustom.length) return uniqueGeneral;
    if (sharePct >= 100 || !uniqueGeneral.length) return uniqueCustom;
    if (sharePct <= 0) return uniqueGeneral;

    // Sample enough unique built-in words to match the requested share without duplicating entries.
    var targetGeneralCount = Math.round(uniqueCustom.length * (100 - sharePct) / sharePct);
    var minGeneral = Math.max(0, 4 - uniqueCustom.length);
    var count = Math.max(minGeneral, Math.min(uniqueGeneral.length, targetGeneralCount));

    var shuffled = uniqueGeneral.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }
    return uniqueCustom.concat(shuffled.slice(0, count));
  }

  function installCustomPool() {
    var EngineCtor = typeof GameEngine !== 'undefined' ? GameEngine : window.GameEngine;
    if (!EngineCtor || EngineCtor.prototype.generateBlock.__reliableCustomPool) return;
    var original = EngineCtor.prototype.generateBlock;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      if (!isEnabled() || !words.length || !this.activeStimuli.includes('aud')) return result;
      var source = document.getElementById('cw-source')?.value || 'mix';
      var share = Number(document.getElementById('cw-freq')?.value ?? 50);
      var generalPool = typeof AFFECTIVE_AUDIO_WORDS !== 'undefined'
        ? AFFECTIVE_AUDIO_WORDS
        : (window.AFFECTIVE_AUDIO_WORDS || []);
      var pool = source === 'exclusive'
        ? Array.from(new Set(words))
        : buildMixedWordPool(words, generalPool, share);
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
    wrapped.__reliableCustomPool = true;
    EngineCtor.prototype.generateBlock = wrapped;
  }

  function patchAudioTiming() {
    var engine = typeof AudioEngine !== 'undefined' ? AudioEngine : window.AudioEngine;
    if (!engine || engine.__reliableTimingInstalled) return;
    engine.__reliableTimingInstalled = true;
    var originalLoad = engine.loadAudioBuffer.bind(engine);
    var originalStop = engine.stopAll.bind(engine);
    var requestToken = 0;
    engine._speechRequestId = engine._speechRequestId || 0;
    engine.loadAudioBuffer = async function (url) {
      if (missingAudio.has(url)) return null;
      var buffer = await originalLoad(url);
      if (!buffer) missingAudio.add(url);
      return buffer;
    };
    engine.speak = function (rawWord) {
      var word = String(rawWord == null ? '' : rawWord).trim();
      if (!word) return null;
      var url = this.getAudioUrl(word);
      var buffer = url && this.bufferCache.get(url);
      if (buffer) return this.playBuffer(buffer, this.dichoticEnabled ? this.getNextDichoticPan() : 0, { volume: 0.72 });
      if (this.dichoticEnabled) {
        var pan = this.getNextDichoticPan();
        return this.playDichoticFallback(word, pan);
      }
      if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return null;
      try {
        var utterance = new SpeechSynthesisUtterance(word);
        var chosen = this.preferredVoice || this.rankedVoices()[0] || null;
        if (chosen) utterance.voice = chosen;
        utterance.pitch = Number(this.voicePitch) || 1;
        utterance.rate = Number(this.voiceRate) || 1;
        utterance.volume = 1;
        utterance.lang = (chosen && chosen.lang) || 'en-US';
        this._activeUtterance = utterance;
        var token = ++requestToken;
        try { speechSynthesis.cancel(); } catch (e) {}
        setTimeout(function () {
          if (token !== requestToken) return;
          try {
            if (speechSynthesis.paused) speechSynthesis.resume();
            speechSynthesis.speak(utterance);
          } catch (e) {}
        }, 0);
      } catch (error) { console.warn('[AudioEngine] Could not start speech:', error); }
      return null;
    };
    engine.stopAll = function () {
      requestToken++;
      this._speechRequestId++;
      this._activeUtterance = null;
      try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
      originalStop();
    };
  }

  function blockWords(engine) {
    if (!engine || !engine.activeStimuli.includes('aud')) return [];
    return Array.from(new Set((engine.trials || []).map(function (trial) { return trial.audWord; }).filter(Boolean)));
  }

  async function preloadBlockWords(engine) {
    var targets = blockWords(engine);
    await Promise.all(targets.map(function (word) {
      var url = AudioEngine.getAudioUrl(word);
      if (!url || missingAudio.has(url) || AudioEngine.bufferCache.has(url)) return Promise.resolve();
      return AudioEngine.loadAudioBuffer(url).catch(function () { return null; });
    }));
  }

  function installBlockPreparation() {
    var app = window.App;
    if (!app || app._reliableAudioBlocksInstalled) return;
    app._reliableAudioBlocksInstalled = true;
    app.startBlock = async function () {
      if (this._audioBlockStartPending) return this._audioBlockStartPending;
      var controller = this;
      this._audioBlockStartPending = (async function () {
        await wordsReady;
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.engine._blockScored = false;
        controller.engine.generateBlock();
        if (controller.engine.activeStimuli.includes('aud')) await preloadBlockWords(controller.engine);
        if (!controller.engine.isRunning || controller.engine.isPaused) return;
        controller.updateHUD();
        controller.updateLevelHUD();
        controller.runTrial();
      })().catch(function (error) {
        console.error('[ATTENTIONAL SHIELD] Audio preparation failed:', error);
        if (controller.engine && controller.engine.isRunning) controller.runTrial();
      }).finally(function () { controller._audioBlockStartPending = null; });
      return this._audioBlockStartPending;
    };
  }

  function installGridAndVoiceUsability() {
    var range = document.getElementById('rng-grid-scale');
    if (range) {
      range.max = '220';
    }
    var select = document.getElementById('sel-voice');
    if (select && !document.getElementById('btn-preview-voice')) {
      var group = document.createElement('div');
      group.className = 'voice-preview-row';
      select.parentNode.insertBefore(group, select);
      group.appendChild(select);
      var button = document.createElement('button');
      button.type = 'button';
      button.id = 'btn-preview-voice';
      button.className = 'btn btn-secondary';
      button.textContent = 'Preview';
      button.addEventListener('click', function () {
        if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
        var voice = window.App?.engine?.voices?.[select.value];
        var utterance = new SpeechSynthesisUtterance('This is a preview of the selected voice.');
        if (voice) utterance.voice = voice;
        utterance.pitch = Number(document.getElementById('rng-pitch')?.value) || 1;
        utterance.rate = Number(document.getElementById('rng-rate')?.value) || 1;
        utterance.lang = voice?.lang || 'en-US';
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
      });
      group.appendChild(button);
    }
  }

  function installTallyPromptAccess() {
    var prompt = document.getElementById('inter-msg');
    if (!prompt || prompt.dataset.enterTallyAccess) return;
    prompt.dataset.enterTallyAccess = '1';
    prompt.setAttribute('role', 'button');
    prompt.setAttribute('tabindex', '0');
    prompt.setAttribute('aria-label', 'Continue to next trial');
    var continueTally = function () {
      if (!prompt.textContent.toUpperCase().includes('PRESS SPACE')) return;
      var app = window.App;
      if (!app?.engine?.isRunning || app.engine.isPaused || !app.engine.getSettings().tally || app.engine.isTrialActive) return;
      prompt.classList.remove('active');
      app.advanceTally();
    };
    prompt.addEventListener('click', continueTally);
    prompt.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); continueTally(); }
    });
    window.addEventListener('keydown', function (event) {
      if (event.repeat || !prompt.classList.contains('active') || !prompt.textContent.toUpperCase().includes('PRESS SPACE')) return;
      if (event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        event.stopPropagation();
        continueTally();
      }
    }, true);
  }

  function addUsabilityStyles() {
    if (document.getElementById('audio-reliability-styles')) return;
    var style = document.createElement('style');
    style.id = 'audio-reliability-styles';
    style.textContent = '.voice-preview-row{display:flex;align-items:center;gap:8px}.voice-preview-row select{min-width:0;flex:1}.voice-preview-row .btn{min-height:38px;padding:7px 10px;font-size:.7rem;white-space:nowrap}#inter-msg[role="button"]{cursor:pointer;user-select:none;-webkit-user-select:none}#inter-msg[role="button"]:focus-visible{outline:2px solid var(--cyan);outline-offset:8px}';
    document.head.appendChild(style);
  }

  function install() {
    addUsabilityStyles();
    installCustomWordControls();
    installCustomPool();
    patchAudioTiming();
    installBlockPreparation();
    installGridAndVoiceUsability();
    installTallyPromptAccess();
    var customListReady = readSavedWords();
    wordsReady = customListReady;
    customListReady.then(function () { renderWords(); });
    var app = window.App;
    if (app && !app._customAudioLaunchGate) {
      app._customAudioLaunchGate = true;
      var originalStartSession = app.startSession.bind(app);
      app.startSession = async function (options) {
        await wordsReady;
        installCustomPool();
        if (typeof speechSynthesis !== 'undefined' && this.engine && !this.engine.voices.length) this.engine.initVoices();
        return originalStartSession(options);
      };
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();
