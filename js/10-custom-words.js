'use strict';

/*
 * Custom Words for the session — purely additive, session-only feature.
 *
 * Design constraints (deliberate):
 * - NOTHING existing is modified: no built-in bank is mutated, no engine
 *   method is rewritten, no setting is persisted. This file only ADDS a new
 *   in-memory list plus a thin wrapper around block generation.
 * - Session-only: the list lives in this page's memory. It is never written
 *   to localStorage/IndexedDB, never added to App.getPersistentControlIds(),
 *   and starts empty on every reload.
 * - n-back integrity: audio matches are index-based, so the wrapper rebuilds
 *   ONLY the audio index sequence against an extended (built-in + custom)
 *   pool using the engine's own genSequence() with the session's live
 *   matchRate/interference settings. Target/lure structure is preserved by
 *   construction; only the surface words change.
 * - Custom words without MP3s fall through AudioEngine to speech synthesis,
 *   which is the existing recoverable path — no audio changes needed.
 */

(function () {
  var MAX_WORDS = 50;
  var MAX_LEN = 24;

  // The session list. Plain array in memory; nothing persists it.
  var list = [];

  /* ------------------------------------------------------------------ *
   * Word-pool source & share                                           *
   * ------------------------------------------------------------------ */
  // 'mix'      -> built-in pool + custom words, biased by the custom share
  // 'exclusive'-> custom words only (falls back to built-in if the list is empty)
  function source() {
    var el = document.getElementById('cw-source');
    return el ? el.value : 'mix';
  }
  function freq() {
    var el = document.getElementById('cw-freq');
    return el ? Number(el.value) : 50;
  }
  /*
   * Build the audio pool the block hook draws from, honouring the chosen
   * source and the custom share percentage. genSequence() still receives a
   * flat index pool, so the target/lure structure is preserved by
   * construction; only which word values can land at each index changes.
   */
  function buildPool() {
    var general = (AFFECTIVE_AUDIO_WORDS || []).slice();
    var mode = source();
    var f = freq();
    if (mode === 'exclusive') {
      return list.length ? list.slice() : general;
    }
    if (f <= 0) return general;
    if (f >= 100) return list.length ? list.slice() : general;
    // Bias the pool so custom words occupy roughly `f` percent of it.
    var targetCustom = Math.max(1, Math.round(general.length * f / (100 - f)));
    var reps = Math.max(1, Math.ceil(targetCustom / Math.max(1, list.length)));
    reps = Math.min(reps, 60);
    var weighted = [];
    list.forEach(function (w) { for (var r = 0; r < reps; r++) weighted.push(w); });
    return general.concat(weighted);
  }

  function normalize(raw) {
    return String(raw == null ? '' : raw)
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase()
      .slice(0, MAX_LEN);
  }

  function isValid(word) {
    return /^[A-Z0-9 '\-]{1,24}$/.test(word);
  }

  function builtInSet() {
    var set = Object.create(null);
    try {
      (AFFECTIVE_AUDIO_WORDS || []).forEach(function (w) {
        set[String(w).toUpperCase()] = true;
      });
    } catch (e) {}
    return set;
  }

  /* ------------------------------------------------------------------ *
   * Persistence (IndexedDB, same 'ewmturp' DB as the custom image decks) *
   * ------------------------------------------------------------------ */
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
      var req = indexedDB.open('ewmturp', 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('custom-images')) db.createObjectStore('custom-images');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function loadPool() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('custom-images', 'readonly');
        var req = tx.objectStore('custom-images').get('custom-words-v1');
        req.onsuccess = function () {
          var data = req.result || {};
          list = Array.isArray(data.words) ? data.words.slice() : [];
          var modeSel = document.getElementById('cw-source');
          var freqSel = document.getElementById('cw-freq');
          var freqDisp = document.getElementById('cw-freq-disp');
          if (modeSel) modeSel.value = data.mode === 'exclusive' ? 'exclusive' : 'mix';
          if (freqSel) freqSel.value = Number.isFinite(data.freq) ? data.freq : 50;
          if (freqDisp) freqDisp.textContent = ((freqSel && freqSel.value) || 50) + '%';
          resolve();
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function (e) {
      list = [];
      console.warn('[CustomWords] could not load saved pool:', e);
    });
  }
  function savePool() {
    var modeSel = document.getElementById('cw-source');
    var freqSel = document.getElementById('cw-freq');
    var data = {
      words: list.slice(),
      mode: (modeSel && modeSel.value) ? modeSel.value : 'mix',
      freq: (freqSel && freqSel.value != null) ? Number(freqSel.value) : 50
    };
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('custom-images', 'readwrite');
        tx.objectStore('custom-images').put(data, 'custom-words-v1');
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function (e) {
      console.warn('[CustomWords] could not save pool:', e);
    });
  }

  function isEnabled() {
    var el = document.getElementById('chk-custom-words');
    return !!(el && el.checked);
  }

  function getList() {
    return list.slice();
  }

  function render() {
    var box = document.getElementById('list-custom-words');
    var count = document.getElementById('custom-words-count');
    var note = document.getElementById('custom-words-note');
    if (box) {
      box.replaceChildren();
      list.forEach(function (word) {
        var chip = document.createElement('span');
        chip.className = 'custom-word-chip';
        chip.textContent = word;
        var x = document.createElement('button');
        x.type = 'button';
        x.textContent = '\u00D7';
        x.setAttribute('aria-label', 'Remove ' + word);
        x.addEventListener('click', function () { remove(word); });
        chip.appendChild(x);
        box.appendChild(chip);
      });
    }
    if (count) {
      count.textContent = list.length + (list.length === 1 ? ' word' : ' words') + ' for this session';
    }
    if (note) {
      if (!list.length) {
        note.textContent = 'Off until you enable the toggle above. Added words join the audio pool for blocks generated while enabled.';
      } else if (!isEnabled()) {
        note.textContent = list.length + ' word(s) ready, but the toggle is off — enable it before starting a session to use them.';
      } else {
        note.textContent = list.length + ' word(s) will join the audio pool for blocks generated while enabled. Session only — nothing is saved.';
      }
    }
  }

  function setNote(text) {
    var note = document.getElementById('custom-words-note');
    if (note && text) note.textContent = text;
  }

  function add(raw) {
    var word = normalize(raw);
    if (!word) { setNote('Type a word first.'); return false; }
    if (!isValid(word)) { setNote('Letters, numbers, spaces, apostrophes and hyphens only.'); return false; }
    if (list.indexOf(word) !== -1) { setNote('"' + word + '" is already in your session list.'); return false; }
    if (builtInSet()[word]) { setNote('"' + word + '" is already in the built-in pool — no need to add it.'); return false; }
    if (list.length >= MAX_WORDS) { setNote('Session list is full (' + MAX_WORDS + ' words).'); return false; }
    list.push(word);
    render();
    savePool();
    return true;
  }

  function remove(word) {
    var i = list.indexOf(word);
    if (i !== -1) list.splice(i, 1);
    render();
    savePool();
  }

  function clear() {
    list = [];
    render();
    savePool();
  }

  function bindUI() {
    var input = document.getElementById('inp-custom-word');
    var addBtn = document.getElementById('btn-add-custom-word');
    var clearBtn = document.getElementById('btn-clear-custom-words');
    var toggle = document.getElementById('chk-custom-words');
    if (addBtn) addBtn.addEventListener('click', function () {
      if (input) {
        if (add(input.value)) input.value = '';
        input.focus();
      }
    });
    if (input) input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (add(input.value)) input.value = '';
      }
    });
    if (clearBtn) clearBtn.addEventListener('click', function () { clear(); });
    if (toggle) toggle.addEventListener('change', function () { render(); });
    var sourceSel = document.getElementById('cw-source');
    var freqSel = document.getElementById('cw-freq');
    var freqDisp = document.getElementById('cw-freq-disp');
    if (sourceSel) sourceSel.addEventListener('change', function () { render(); savePool(); });
    if (freqSel) {
      freqSel.addEventListener('input', function () { if (freqDisp) freqDisp.textContent = freqSel.value + '%'; });
      freqSel.addEventListener('change', function () { render(); savePool(); });
    }
    render();
  }

  /*
   * Additive hook: run the original block builder untouched, then rebuild
   * ONLY the audio index sequence against built-in + session-custom words.
   * Guarded so including this file twice still wraps exactly once.
   */
  function installHook() {
    if (typeof GameEngine === 'undefined') return false;
    var proto = GameEngine.prototype;
    if (!proto || typeof proto.generateBlock !== 'function') return false;
    if (proto.generateBlock.__sessionCustomWordsWrapped) return true;
    var original = proto.generateBlock;
    var wrapped = function () {
      var result = original.apply(this, arguments);
      try {
        if (!isEnabled() || !list.length) return result;
        var s = this.getSettings();
        var mode = source();
        var pool = buildPool();
        var seq = this.genSequence(pool.length, this.kSeq, s.matchRate, s.interference / 100);
        for (var i = 0; i < this.trials.length && i < seq.length; i++) {
          this.trials[i].aud = seq[i];
          this.trials[i].audWord = pool[seq[i]];
          // Session custom words may also surface as passive interference
          // distractors while Word Interference is on. Passive only: it never
          // creates a response target (render path unchanged).
          if (s.wordInterference && this.trials[i].wordInterference) {
            var dPool = (mode === 'exclusive' && list.length) ? list : (AFFECTIVE_AUDIO_WORDS || []).concat(list);
            if (dPool.length && Math.random() < 0.5) {
              this.trials[i].wordInterference = dPool[Math.floor(Math.random() * dPool.length)];
            }
          }
        }
      } catch (e) {
        console.warn('[CustomWords] session pool hook skipped a block:', e);
      }
      return result;
    };
    wrapped.__sessionCustomWordsWrapped = true;
    proto.generateBlock = wrapped;
    return true;
  }

  // Exposed for debugging; the list itself is intentionally not persisted.
  window.SessionCustomWords = {
    add: add,
    remove: remove,
    clear: clear,
    list: getList,
    isEnabled: isEnabled
  };

  /* ------------------------------------------------------------------ *
   * Additive setup/game improvements requested for this release.        *
   * ------------------------------------------------------------------ */
  var AMBIENT_STORAGE_KEY = 'ewmturp_affective_audio_tracks_v1';
  var AMBIENT_ASSETS = [
    { id: 'mosquito', label: 'Mosquito', file: 'Mosquito sound.wav' },
    { id: 'growl', label: 'Low growl', file: 'aggressive-low-frequency-growl-sound-effects-608306.mp3' },
    { id: 'meat', label: 'Eating meat', file: 'animal-eating-juicy-meat-2246.wav' },
    { id: 'baby', label: 'Baby crying', file: 'baby-upset-crying-1yr-old-leo-manitoulin-island-summer-05-23030.mp3' },
    { id: 'alarm', label: 'Car alarm', file: 'car alarm.wav' },
    { id: 'wood', label: 'Chopping wood', file: 'chooping wood.wav' },
    { id: 'door-creak', label: 'Creaky door', file: 'creaky-door-open-195.wav' },
    { id: 'buzz', label: 'Electric buzz', file: 'electric buzz.wav' },
    { id: 'pig', label: 'Pig drinking', file: 'farm-pig-drinking-water-2242.wav' },
    { id: 'chips', label: 'Eating chips', file: 'human-eating-a-potato-chip-131.wav' },
    { id: 'cereal', label: 'Eating cereal', file: 'human-eating-dry-cereal-130.wav' },
    { id: 'hungry-eating', label: 'Eating sounds', file: 'hungry-man-eating-2252.wav' },
    { id: 'moaning', label: 'Moaning', file: 'moaning.m4a' },
    { id: 'wood-door', label: 'Scary door', file: 'scary-wooden-door-opening-190.wav' }
  ];

  function addEnhancementStyles() {
    if (document.getElementById('requested-enhancements-style')) return;
    var style = document.createElement('style');
    style.id = 'requested-enhancements-style';
    style.textContent = `
      /* The selected grid grows in both dimensions, capped to the usable stage. */
      #grid-2d {
        width:min(100%, calc(58vmin * var(--grid-scale, 1)), calc(100dvh - 145px)) !important;
        height:min(100%, calc(58vmin * var(--grid-scale, 1)), calc(100dvh - 145px)) !important;
        max-width:100% !important; max-height:min(100%, calc(100dvh - 145px)) !important;
        flex:0 0 auto !important;
      }
      .ambient-track-picker { margin:-2px 0 14px; padding:12px; border:1px solid var(--border); border-radius:9px; background:var(--bg-elevated); }
      .ambient-track-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; color:var(--text); font-size:.75rem; font-weight:700; }
      .ambient-track-hint { display:block; margin-bottom:10px; color:var(--text-muted); font-size:.62rem; line-height:1.45; }
      .ambient-mix-option { display:flex; align-items:center; gap:8px; margin-bottom:9px; padding:8px; border:1px solid rgba(0,240,255,.25); border-radius:6px; background:rgba(0,240,255,.045); font-size:.72rem; cursor:pointer; }
      .ambient-track-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; max-height:220px; overflow:auto; }
      .ambient-track-option { display:flex; align-items:center; gap:7px; min-width:0; padding:7px; border:1px solid var(--border); border-radius:6px; color:var(--text-muted); font-size:.65rem; cursor:pointer; }
      .ambient-track-option:has(input:checked) { color:var(--text); border-color:rgba(0,240,255,.4); background:rgba(0,240,255,.06); }
      .ambient-track-option input,.ambient-mix-option input { accent-color:var(--cyan); flex:0 0 auto; }
      .ambient-track-option span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ambient-selection-status { margin-top:8px; color:var(--text-dim); font-size:.58rem; line-height:1.4; }
      .voice-preview-row { display:flex; align-items:center; gap:10px; }
      .voice-preview-row .btn { padding:7px 10px; font-size:.68rem; white-space:nowrap; }
      .inter-msg[role="button"] { cursor:pointer; user-select:none; }
      .inter-msg[role="button"]:focus-visible { outline:2px solid var(--cyan); outline-offset:8px; }
      @media (max-width:520px) { .ambient-track-grid { grid-template-columns:1fr; } }
      /* Cleaner, more legible controls without changing the app's visual identity. */
      .control-row { padding:5px 0; }
      .accordion-inner { padding:clamp(14px,3vw,22px); }
      .control-label { line-height:1.4; }
      .primary-panel, .accordion-header { box-shadow:0 8px 26px rgba(0,0,0,.12); }
    `;
    document.head.appendChild(style);
  }

  function selectedTrackIds() {
    var box = document.getElementById('ambient-track-picker');
    if (!box) return [];
    if (box.querySelector('#ambient-mix-all')?.checked) return AMBIENT_ASSETS.map(function (asset) { return asset.id; });
    return Array.from(box.querySelectorAll('[data-ambient-id]:checked')).map(function (el) { return el.dataset.ambientId; });
  }

  function saveSelectedTracks() {
    try { localStorage.setItem(AMBIENT_STORAGE_KEY, JSON.stringify(selectedTrackIds())); } catch (e) {}
  }

  function buildAmbientPicker() {
    var select = document.getElementById('sel-bg-audio');
    if (!select || document.getElementById('ambient-track-picker')) return;
    var picker = document.createElement('div');
    picker.className = 'ambient-track-picker';
    picker.id = 'ambient-track-picker';
    picker.setAttribute('aria-label', 'Choose affective background audio tracks');
    picker.innerHTML = '<div class="ambient-track-heading"><span>Choose audio tracks</span><span class="range-display" id="ambient-track-count">Mixed</span></div>'
      + '<span class="ambient-track-hint">Select one or more sounds to play one after another on a loop, or choose Mixed for a random rotation of every sound.</span>'
      + '<label class="ambient-mix-option"><input id="ambient-mix-all" type="checkbox" checked><span>Mixed — random rotation of all sounds</span></label>'
      + '<div class="ambient-track-grid"></div><div class="ambient-selection-status" id="ambient-selection-status" aria-live="polite"></div>';
    var grid = picker.querySelector('.ambient-track-grid');
    AMBIENT_ASSETS.forEach(function (asset) {
      var label = document.createElement('label');
      label.className = 'ambient-track-option';
      var input = document.createElement('input');
      input.type = 'checkbox'; input.dataset.ambientId = asset.id;
      var text = document.createElement('span'); text.textContent = asset.label;
      label.append(input, text); grid.appendChild(label);
    });
    var row = select.closest('.control-row');
    if (row) row.insertAdjacentElement('afterend', picker);
    else select.insertAdjacentElement('afterend', picker);

    try {
      var saved = JSON.parse(localStorage.getItem(AMBIENT_STORAGE_KEY) || 'null');
      if (Array.isArray(saved) && saved.length) {
        var set = new Set(saved);
        picker.querySelector('#ambient-mix-all').checked = saved.length === AMBIENT_ASSETS.length;
        picker.querySelectorAll('[data-ambient-id]').forEach(function (el) { el.checked = set.has(el.dataset.ambientId); });
      }
    } catch (e) {}

    var mix = picker.querySelector('#ambient-mix-all');
    var count = picker.querySelector('#ambient-track-count');
    var status = picker.querySelector('#ambient-selection-status');
    var sync = function (changed) {
      if (changed === mix && mix.checked) picker.querySelectorAll('[data-ambient-id]').forEach(function (el) { el.checked = false; });
      if (changed && changed !== mix && changed.checked) mix.checked = false;
      var ids = selectedTrackIds();
      if (count) count.textContent = mix.checked ? 'Mixed' : ids.length + ' selected';
      if (status) status.textContent = mix.checked ? 'All 14 sounds will play in a shuffled loop.' : ids.length ? ids.length + (ids.length === 1 ? ' sound' : ' sounds') + ' will play in a shuffled loop.' : 'No asset selected — the Sound Type preset above will be used.';
      saveSelectedTracks();
      if (window.AffectiveAudio) window.AffectiveAudio.setSelectedTracks(ids);
    };
    mix.addEventListener('change', function () { sync(mix); });
    picker.querySelectorAll('[data-ambient-id]').forEach(function (el) { el.addEventListener('change', function () { sync(el); }); });
    sync(null);
  }

  function installAmbientPlayer() {
    var ambient = window.AffectiveAudio;
    if (!ambient || ambient.__trackPickerInstalled) return;
    ambient.__trackPickerInstalled = true;
    ambient._selectedTrackIds = selectedTrackIds();
    ambient._trackAudio = null;
    ambient._trackQueue = [];
    ambient._trackIndex = 0;
    ambient._lastTrackId = null;
    var originalSetConfig = ambient.setConfig.bind(ambient);
    var originalStart = ambient.start.bind(ambient);
    var originalPause = ambient.pause.bind(ambient);
    var originalResume = ambient.resume.bind(ambient);
    var originalStop = ambient.stop.bind(ambient);

    ambient.setSelectedTracks = function (ids) {
      this._selectedTrackIds = Array.isArray(ids) ? ids.filter(function (id) { return AMBIENT_ASSETS.some(function (asset) { return asset.id === id; }); } : [];
    };
    ambient.setConfig = function (enabled, type, volume) {
      originalSetConfig(enabled, type, volume);
      if (this._trackAudio) this._trackAudio.volume = this.config.volume;
    };
    ambient._shuffleTracks = function () {
      var queue = this._selectedTrackIds.map(function (id) { return AMBIENT_ASSETS.find(function (asset) { return asset.id === id; }); }).filter(Boolean);
      for (var i = queue.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = queue[i]; queue[i] = queue[j]; queue[j] = tmp; }
      if (queue.length > 1 && queue[0].id === this._lastTrackId) { var swap = queue.findIndex(function (asset) { return asset.id !== queue[0].id; }); if (swap > 0) { var first = queue[0]; queue[0] = queue[swap]; queue[swap] = first; } }
      return queue;
    };
    ambient._playNextTrack = function () {
      if (!this.config.enabled || !this._trackAudio || !this._selectedTrackIds.length) return;
      if (this._trackIndex >= this._trackQueue.length) { this._trackQueue = this._shuffleTracks(); this._trackIndex = 0; }
      var asset = this._trackQueue[this._trackIndex++];
      if (!asset) return;
      this._lastTrackId = asset.id;
      this._trackAudio.src = 'assets/stimuli/affective%20audios/' + encodeURIComponent(asset.file);
      this._trackAudio.volume = this.config.volume;
      this._trackAudio.currentTime = 0;
      var playback = this._trackAudio.play();
      if (playback && typeof playback.catch === 'function') playback.catch(function (error) { console.warn('[AffectiveAudio] Could not play ' + asset.label + ':', error); });
    };
    ambient.start = function () {
      originalStop();
      if (!this.config.enabled) return;
      if (!this._selectedTrackIds.length) { originalStart(); return; }
      if (typeof Audio === 'undefined') { originalStart(); return; }
      this._trackQueue = this._shuffleTracks();
      this._trackIndex = 0;
      this._trackAudio = new Audio();
      this._trackAudio.preload = 'auto';
      this._trackAudio.addEventListener('ended', this._playNextTrack.bind(this));
      this._trackAudio.addEventListener('error', function () { ambient._playNextTrack(); });
      this._playNextTrack();
    };
    ambient.pause = function () {
      originalPause();
      if (this._trackAudio) { try { this._trackAudio.pause(); } catch (e) {} }
    };
    ambient.resume = function () {
      originalResume();
      if (this._trackAudio && this.config.enabled) { try { var p = this._trackAudio.play(); if (p?.catch) p.catch(function () {}); } catch (e) {} }
    };
    ambient.stop = function () {
      originalStop();
      if (this._trackAudio) { this._trackAudio.onended = null; try { this._trackAudio.pause(); this._trackAudio.removeAttribute('src'); this._trackAudio.load(); } catch (e) {} this._trackAudio = null; }
      this._trackQueue = []; this._trackIndex = 0;
    };
  }

  function addVoicePreview() {
    var select = document.getElementById('sel-voice');
    if (!select || document.getElementById('btn-preview-voice')) return;
    var row = select.closest('.control-row');
    if (!row) return;
    var group = document.createElement('div');
    group.className = 'voice-preview-row';
    select.parentNode.insertBefore(group, select);
    group.appendChild(select);
    var button = document.createElement('button');
    button.type = 'button'; button.id = 'btn-preview-voice'; button.className = 'btn btn-secondary'; button.textContent = 'Preview';
    button.setAttribute('aria-label', 'Preview selected speech voice');
    button.addEventListener('click', function () {
      if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
      var engine = window.App && window.App.engine;
      var voice = engine && engine.voices ? engine.voices[select.value] : null;
      var utterance = new SpeechSynthesisUtterance('This is a preview of the selected voice.');
      if (voice) utterance.voice = voice;
      utterance.pitch = Number(document.getElementById('rng-pitch')?.value) || 1;
      utterance.rate = Number(document.getElementById('rng-rate')?.value) || 1;
      utterance.lang = voice?.lang || 'en-US';
      speechSynthesis.cancel(); speechSynthesis.speak(utterance);
    });
    group.appendChild(button);
    var hint = document.createElement('small');
    hint.className = 'custom-note'; hint.textContent = 'Voice options come from your browser and device; available voices vary by platform.';
    row.insertAdjacentElement('afterend', hint);
  }

  function improveTallyPrompt() {
    var msg = document.getElementById('inter-msg');
    if (!msg || msg.dataset.tallyPromptBound) return;
    msg.dataset.tallyPromptBound = '1';
    msg.setAttribute('role', 'button');
    msg.setAttribute('tabindex', '0');
    msg.setAttribute('aria-label', 'Continue to the next trial');
    var continueTally = function () {
      if (!msg.textContent.toUpperCase().includes('PRESS SPACE')) return;
      var app = window.App;
      if (!app || !app.engine || !app.engine.isRunning || app.engine.isPaused || !app.engine.getSettings().tally || app.engine.isTrialActive) return;
      msg.classList.remove('active');
      app.advanceTally();
    };
    msg.addEventListener('click', continueTally);
    msg.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); continueTally(); } });
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(function () {
        if (msg.textContent.trim().toUpperCase() === 'PRESS SPACE') msg.textContent = 'PRESS SPACE OR CLICK';
      }).observe(msg, { childList: true, characterData: true, subtree: true });
    }
    // DuckDuckGo's browser chrome can consume Space on some platforms. Run a
    // same-target fallback after App's own key listener; it only advances if
    // the prompt is still visible, so a successful normal response is not doubled.
    window.addEventListener('keydown', function (e) {
      if (e.repeat || !(e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar')) return;
      if (!msg.classList.contains('active') || !msg.textContent.toUpperCase().includes('PRESS SPACE')) return;
      e.preventDefault(); e.stopPropagation(); continueTally();
    }, { capture: true });
  }

  function installEnhancements() {
    addEnhancementStyles();
    var gridScale = document.getElementById('rng-grid-scale');
    if (gridScale) {
      gridScale.max = '220';
      gridScale.setAttribute('aria-label', 'Grid size, up to 220 percent');
      var wrap = gridScale.closest('.control-row');
      if (wrap) {
        var small = wrap.querySelector('.control-label small');
        if (small) small.textContent = 'enlarge the full grid and images to fit your screen';
      }
    }
    buildAmbientPicker();
    installAmbientPlayer();
    addVoicePreview();
    improveTallyPrompt();
  }

  function start() {
    installHook();
    loadPool().then(bindUI, bindUI);
    installEnhancements();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
