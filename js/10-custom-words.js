'use strict';

/* Session custom vocabulary and progressive setup enhancements. */
(function () {
  var MAX_WORDS = 50;
  var MAX_LEN = 24;
  var list = [];
  var DB_NAME = 'ewmturp';
  var STORE_NAME = 'custom-images';
  var AMBIENT_STORAGE_KEY = 'ewmturp_affective_audio_tracks_v2';
  var audioAssets = [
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
    { id: 'eating', label: 'Eating sounds', file: 'hungry-man-eating-2252.wav' },
    { id: 'moaning', label: 'Moaning', file: 'moaning.m4a' },
    { id: 'scary-door', label: 'Scary door', file: 'scary-wooden-door-opening-190.wav' },
    { id: 'swallow', label: 'Swallowing water', file: 'swallowing-a-water-drink-in-the-throat-150.wav' }
  ];

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('IndexedDB unavailable'));
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function readWords() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get('custom-words-v1');
        req.onsuccess = function () { list = Array.isArray(req.result && req.result.words) ? req.result.words : []; resolve(); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { list = []; });
  }
  function saveWords() {
    var source = document.getElementById('cw-source');
    var freq = document.getElementById('cw-freq');
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ words: list.slice(), mode: source ? source.value : 'mix', freq: freq ? Number(freq.value) : 50 }, 'custom-words-v1');
        tx.oncomplete = resolve; tx.onerror = function () { reject(tx.error); };
      });
    }).catch(function () {});
  }
  function normalize(value) { return String(value || '').trim().replace(/\s+/g, ' ').toUpperCase().slice(0, MAX_LEN); }
  function enabled() { return !!document.getElementById('chk-custom-words')?.checked; }
  function renderWords(note) {
    var listEl = document.getElementById('list-custom-words');
    var count = document.getElementById('custom-words-count');
    var noteEl = document.getElementById('custom-words-note');
    if (listEl) {
      listEl.replaceChildren();
      list.forEach(function (word) {
        var chip = document.createElement('span'); chip.className = 'custom-word-chip'; chip.append(document.createTextNode(word));
        var remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.setAttribute('aria-label', 'Remove ' + word);
        remove.addEventListener('click', function () { list = list.filter(function (w) { return w !== word; }); renderWords(); saveWords(); });
        chip.appendChild(remove); listEl.appendChild(chip);
      });
    }
    if (count) count.textContent = list.length + (list.length === 1 ? ' word' : ' words') + ' for this session';
    if (noteEl) noteEl.textContent = note || (!list.length ? 'Add words with Enter. Enable the toggle to include them in the audio pool.' : enabled() ? 'Custom words will be used in the audio pool for this session.' : 'Words are ready; enable the toggle above to use them.');
  }
  function addWord(value) {
    var word = normalize(value);
    var note;
    if (!word) note = 'Type a word first.';
    else if (!/^[A-Z0-9 '\-]{1,24}$/.test(word)) note = 'Use letters, numbers, spaces, apostrophes or hyphens.';
    else if (list.includes(word)) note = 'That word is already in your list.';
    else if ((window.AFFECTIVE_AUDIO_WORDS || []).some(function (w) { return String(w).toUpperCase() === word; })) note = 'That word is already in the built-in pool.';
    else if (list.length >= MAX_WORDS) note = 'Your list is full (50 words).';
    else { list.push(word); renderWords(); saveWords(); return true; }
    renderWords(note); return false;
  }
  function installCustomWords() {
    var input = document.getElementById('inp-custom-word');
    var add = document.getElementById('btn-add-custom-word');
    var clear = document.getElementById('btn-clear-custom-words');
    var toggle = document.getElementById('chk-custom-words');
    function submit() { if (input && addWord(input.value)) input.value = ''; }
    if (add) add.addEventListener('click', submit);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    if (clear) clear.addEventListener('click', function () { list = []; renderWords(); saveWords(); });
    if (toggle) toggle.addEventListener('change', function () { renderWords(); });
    ['cw-source', 'cw-freq'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('change', saveWords); });
    renderWords();
    if (window.GameEngine && !GameEngine.prototype.generateBlock.__customWordsInstalled) {
      var original = GameEngine.prototype.generateBlock;
      var wrapped = function () {
        var result = original.apply(this, arguments);
        if (!enabled() || !list.length) return result;
        var general = (window.AFFECTIVE_AUDIO_WORDS || []).slice();
        var source = document.getElementById('cw-source')?.value || 'mix';
        var share = Number(document.getElementById('cw-freq')?.value || 50);
        var pool;
        if (source === 'exclusive' || share >= 100) pool = list.slice();
        else if (share <= 0) pool = general;
        else {
          var customCount = Math.min(3000, Math.max(1, Math.round(general.length * share / (100 - share))));
          pool = general.concat(Array.from({ length: customCount }, function (_, i) { return list[i % list.length]; }));
        }
        if (!pool.length) return result;
        var settings = this.getSettings();
        var sequence = this.genSequence(pool.length, this.kSeq, settings.matchRate, settings.interference / 100);
        this.trials.forEach(function (trial, i) { if (sequence[i] !== undefined) { trial.aud = sequence[i]; trial.audWord = pool[sequence[i]]; } });
        return result;
      };
      wrapped.__customWordsInstalled = true; GameEngine.prototype.generateBlock = wrapped;
    }
  }

  function installStyles() {
    if (document.getElementById('ux-refresh-styles')) return;
    var style = document.createElement('style'); style.id = 'ux-refresh-styles';
    style.textContent = `
      :root { --shell: min(1120px, calc(100vw - 32px)); }
      .setup-wrap { padding:clamp(12px,3vw,32px); gap:8px; }
      .setup-header { padding:18px 0 12px; }
      .setup-header h1 { letter-spacing:.04em; }
      .setup-header .subtitle { letter-spacing:.12em; }
      .stats-bar { margin:0 auto 16px; width:min(var(--shell),100%); justify-content:space-around; gap:12px; }
      .primary-panel { padding:clamp(16px,3vw,28px); }
      .panel-title { font-size:.72rem; letter-spacing:.12em; margin:18px 0 12px; }
      .primary-panel > .panel-title:first-child { margin-top:0; }
      .control-row { min-height:46px; padding:8px 0; margin-bottom:6px; border-bottom:1px solid rgba(255,255,255,.045); }
      .control-row:last-child { border-bottom:0; }
      .control-label { font-size:.88rem; }
      .control-label small { font-size:.68rem; line-height:1.45; }
      select, input[type="number"], .custom-words-row input { min-height:40px; }
      select { max-width:min(52vw,320px) !important; }
      input[type="range"] { width:clamp(110px,22vw,190px) !important; }
      .mode-card,.stimulus-feature-card,.accordion-header { border-radius:12px; }
      .mode-card { padding:16px 10px; }
      .stimulus-feature-card { min-height:78px; }
      .accordion { max-width:var(--shell); }
      .accordion-header { min-height:52px; }
      .accordion-body { transition:max-height .25s ease; }
      .accordion.open .accordion-body { max-height:min(78vh,1600px); }
      .accordion-inner { padding:clamp(14px,3vw,24px); }
      .btn-row { max-width:var(--shell); position:sticky; bottom:0; z-index:12; padding:10px 0 max(10px,env(safe-area-inset-bottom)); background:linear-gradient(180deg,transparent,var(--bg) 26%); }
      .btn { min-height:46px; }
      .ambient-picker { position:relative; margin:4px 0 14px; padding:12px; border:1px solid var(--border); border-radius:10px; background:var(--bg-elevated); }
      .ambient-picker-toggle { width:100%; min-height:42px; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 11px; border:1px solid var(--border); border-radius:7px; color:var(--text); background:var(--bg-panel); text-align:left; cursor:pointer; }
      .ambient-picker-toggle::after { content:'▾'; color:var(--cyan); }
      .ambient-picker-menu { display:none; margin-top:8px; padding:8px; border:1px solid var(--border); border-radius:8px; background:var(--bg-panel); }
      .ambient-picker.open .ambient-picker-menu { display:block; }
      .ambient-choice { display:flex; align-items:center; gap:9px; min-height:38px; padding:7px 8px; border-radius:6px; color:var(--text-muted); font-size:.75rem; cursor:pointer; }
      .ambient-choice:hover,.ambient-choice:has(input:checked) { color:var(--text); background:rgba(0,240,255,.07); }
      .ambient-choice input { accent-color:var(--cyan); }
      .ambient-choice.mixed { margin-bottom:5px; border-bottom:1px solid var(--border); color:var(--text); }
      .ambient-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2px 6px; max-height:250px; overflow:auto; }
      .ambient-summary { margin-top:7px; color:var(--text-muted); font-size:.65rem; line-height:1.45; }
      .voice-preview-row { display:flex; align-items:center; gap:8px; }
      .voice-preview-row select { width:min(42vw,260px); }
      .voice-preview-row .btn { padding:8px 11px; font-size:.72rem; white-space:nowrap; }
      .inter-msg[role="button"] { cursor:pointer; user-select:none; -webkit-user-select:none; }
      .inter-msg[role="button"]:focus-visible { outline:2px solid var(--cyan); outline-offset:8px; }
      @media(max-width:700px) { :root { --shell:calc(100vw - 24px); } .mode-cards { grid-template-columns:1fr !important; } .ambient-options { grid-template-columns:1fr; } .stats-bar { gap:8px; padding:10px 6px; } .stat-chip .lbl { font-size:.48rem; } .btn-row { flex-direction:column; } }
      @media(prefers-reduced-motion:reduce) { *,*::before,*::after { scroll-behavior:auto !important; transition-duration:.01ms !important; animation-duration:.01ms !important; } }
    `;
    document.head.appendChild(style);
  }

  function loadTrackSelection() {
    try { var saved = JSON.parse(localStorage.getItem(AMBIENT_STORAGE_KEY) || 'null'); if (Array.isArray(saved)) return saved.filter(function (id) { return audioAssets.some(function (a) { return a.id === id; }); }); } catch (e) {}
    return audioAssets.map(function (a) { return a.id; });
  }
  var chosenTracks = loadTrackSelection();
  function persistTracks() { try { localStorage.setItem(AMBIENT_STORAGE_KEY, JSON.stringify(chosenTracks)); } catch (e) {} }
  function installAmbientSoundPicker() {
    var select = document.getElementById('sel-bg-audio');
    if (!select || document.getElementById('ambient-sound-picker')) return;
    var savedType = select.value;
    select.innerHTML = '<option value="tension">Tension drone</option><option value="jumpscare">Jumpscare stabs</option><option value="selected_tracks">Selected audio tracks</option>';
    audioAssets.forEach(function (asset) { var option = document.createElement('option'); option.value = 'asset:' + asset.id; option.textContent = asset.label; select.appendChild(option); });
    if (['tension','jumpscare'].includes(savedType)) select.value = savedType;
    else select.value = chosenTracks.length === 1 ? 'asset:' + chosenTracks[0] : 'selected_tracks';
    var row = select.closest('.control-row');
    var picker = document.createElement('div'); picker.className = 'ambient-picker'; picker.id = 'ambient-sound-picker';
    picker.innerHTML = '<button type="button" class="ambient-picker-toggle" aria-haspopup="true" aria-expanded="false"><span>Choose one or more sounds</span></button><div class="ambient-picker-menu"><label class="ambient-choice mixed"><input type="checkbox" data-mix-all> Mixed — randomly rotate all sounds</label><div class="ambient-options"></div><p class="ambient-summary" aria-live="polite"></p></div>';
    var options = picker.querySelector('.ambient-options');
    audioAssets.forEach(function (asset) { var label = document.createElement('label'); label.className = 'ambient-choice'; var input = document.createElement('input'); input.type = 'checkbox'; input.dataset.trackId = asset.id; input.checked = chosenTracks.includes(asset.id); var text = document.createElement('span'); text.textContent = asset.label; label.append(input, text); options.appendChild(label); });
    if (row) row.insertAdjacentElement('afterend', picker); else select.insertAdjacentElement('afterend', picker);
    var toggle = picker.querySelector('.ambient-picker-toggle');
    var mix = picker.querySelector('[data-mix-all]');
    var summary = picker.querySelector('.ambient-summary');
    var sync = function (changed) {
      var checks = Array.from(picker.querySelectorAll('[data-track-id]'));
      if (changed === mix && mix.checked) checks.forEach(function (el) { el.checked = true; });
      if (changed && changed !== mix) { mix.checked = checks.every(function (el) { return el.checked; }); }
      chosenTracks = checks.filter(function (el) { return el.checked; }).map(function (el) { return el.dataset.trackId; });
      if (!chosenTracks.length) { chosenTracks = audioAssets.map(function (a) { return a.id; }); mix.checked = true; checks.forEach(function (el) { el.checked = true; }); }
      var labels = chosenTracks.map(function (id) { return audioAssets.find(function (a) { return a.id === id; }).label; });
      toggle.querySelector('span').textContent = mix.checked ? 'Mixed — all affective sounds' : labels.length <= 2 ? labels.join(', ') : labels.length + ' sounds selected';
      summary.textContent = mix.checked ? 'Every sound will play in random order, then shuffle and repeat.' : labels.length === 1 ? labels[0] + ' will loop for the session.' : labels.length + ' selected sounds will play in shuffled order and repeat.';
      select.value = chosenTracks.length === 1 ? 'asset:' + chosenTracks[0] : 'selected_tracks';
      persistTracks();
      if (window.AffectiveAudio) window.AffectiveAudio.setSelectedTracks(chosenTracks);
    };
    toggle.addEventListener('click', function () { var open = picker.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); });
    picker.addEventListener('change', function (e) { if (e.target.matches('[data-track-id], [data-mix-all]')) sync(e.target); });
    document.addEventListener('click', function (e) { if (!picker.contains(e.target)) { picker.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); } });
    select.addEventListener('change', function () {
      if (select.value.startsWith('asset:')) { var id = select.value.slice(6); chosenTracks = [id]; picker.querySelectorAll('[data-track-id]').forEach(function (el) { el.checked = el.dataset.trackId === id; }); mix.checked = false; }
      else if (select.value === 'selected_tracks' || select.value === 'tension' || select.value === 'jumpscare') { if (select.value === 'selected_tracks') picker.classList.add('open'); }
      sync(null);
      if (window.AffectiveAudio) window.AffectiveAudio.setConfig(document.getElementById('chk-bg-audio')?.checked, select.value, (Number(document.getElementById('rng-bg-volume')?.value) || 0) / 100);
    });
    sync(null);
  }

  function installTrackPlayer() {
    if (typeof AffectiveAudio === 'undefined' || AffectiveAudio.__trackPlayerInstalled) return;
    var audio = AffectiveAudio;
    audio.__trackPlayerInstalled = true;
    audio._selectedTracks = chosenTracks.slice(); audio._customTrackAudio = null; audio._trackQueue = []; audio._trackIndex = 0; audio._trackLast = null;
    var originalSetConfig = audio.setConfig.bind(audio), originalStart = audio.start.bind(audio), originalPause = audio.pause.bind(audio), originalResume = audio.resume.bind(audio), originalStop = audio.stop.bind(audio);
    audio.setSelectedTracks = function (ids) { this._selectedTracks = Array.isArray(ids) ? ids.slice() : []; };
    audio.setConfig = function (enabled, type, volume) { originalSetConfig(enabled, type, volume); if (this._customTrackAudio) this._customTrackAudio.volume = this.config.volume; };
    audio._shuffleTrackQueue = function () {
      var ids = this.config.type === 'selected_tracks' || (this.config.type && this.config.type.startsWith('asset:')) ? this._selectedTracks.slice() : [];
      if (this.config.type && this.config.type.startsWith('asset:')) ids = [this.config.type.slice(6)];
      var queue = ids.map(function (id) { return audioAssets.find(function (a) { return a.id === id; }); }).filter(Boolean);
      for (var i = queue.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
      if (queue.length > 1 && queue[0].id === this._trackLast) { var swap = queue.findIndex(function (a) { return a.id !== queue[0].id; }); if (swap > 0) [queue[0], queue[swap]] = [queue[swap], queue[0]]; }
      return queue;
    };
    audio._playNextAmbientTrack = function () {
      if (!this.config.enabled || !this._customTrackAudio) return;
      if (this._trackIndex >= this._trackQueue.length) { this._trackQueue = this._shuffleTrackQueue(); this._trackIndex = 0; }
      var track = this._trackQueue[this._trackIndex++]; if (!track) return;
      this._trackLast = track.id;
      this._customTrackAudio.src = 'assets/stimuli/affective%20audios/' + encodeURIComponent(track.file);
      this._customTrackAudio.loop = this._trackQueue.length === 1;
      this._customTrackAudio.volume = this.config.volume;
      var result = this._customTrackAudio.play(); if (result && result.catch) result.catch(function (err) { console.warn('[AffectiveAudio] Playback unavailable:', track.label, err); });
    };
    audio.start = function () {
      originalStop();
      if (!this.config.enabled) return;
      if (this.config.type === 'tension' || this.config.type === 'jumpscare') { originalStart(); return; }
      this._trackQueue = this._shuffleTrackQueue(); this._trackIndex = 0;
      if (!this._trackQueue.length) { originalStart(); return; }
      this._customTrackAudio = new Audio(); this._customTrackAudio.preload = 'auto';
      this._customTrackAudio.addEventListener('ended', this._playNextAmbientTrack.bind(this));
      this._customTrackAudio.addEventListener('error', this._playNextAmbientTrack.bind(this));
      this._playNextAmbientTrack();
    };
    audio.pause = function () { originalPause(); if (this._customTrackAudio) this._customTrackAudio.pause(); };
    audio.resume = function () { originalResume(); if (this._customTrackAudio && this.config.enabled) { var result = this._customTrackAudio.play(); if (result && result.catch) result.catch(function () {}); } };
    audio.stop = function () { originalStop(); if (this._customTrackAudio) { this._customTrackAudio.pause(); this._customTrackAudio.removeAttribute('src'); this._customTrackAudio.load(); this._customTrackAudio = null; } this._trackQueue = []; this._trackIndex = 0; };
  }

  function addVoicePreview() {
    var select = document.getElementById('sel-voice');
    if (!select || document.getElementById('btn-preview-voice')) return;
    var row = select.closest('.control-row'); if (!row) return;
    var group = document.createElement('div'); group.className = 'voice-preview-row'; select.parentNode.insertBefore(group, select); group.appendChild(select);
    var button = document.createElement('button'); button.type = 'button'; button.id = 'btn-preview-voice'; button.className = 'btn btn-secondary'; button.textContent = 'Preview';
    button.addEventListener('click', function () {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      var engine = window.App && window.App.engine, voice = engine && engine.voices ? engine.voices[select.value] : null;
      var utterance = new SpeechSynthesisUtterance('This is a preview of the selected voice.'); if (voice) utterance.voice = voice;
      utterance.pitch = Number(document.getElementById('rng-pitch')?.value) || 1; utterance.rate = Number(document.getElementById('rng-rate')?.value) || 1; utterance.lang = voice?.lang || 'en-US';
      speechSynthesis.cancel(); speechSynthesis.speak(utterance);
    });
    group.appendChild(button);
  }

  function installTallyFix() {
    var prompt = document.getElementById('inter-msg'); if (!prompt || prompt.dataset.tallyFixInstalled) return;
    prompt.dataset.tallyFixInstalled = '1'; prompt.setAttribute('role', 'button'); prompt.setAttribute('tabindex', '0'); prompt.setAttribute('aria-label', 'Continue to next trial');
    var advance = function () {
      if (!prompt.textContent.toUpperCase().includes('PRESS SPACE')) return;
      var app = window.App;
      if (!app || !app.engine || !app.engine.isRunning || app.engine.isPaused || !app.engine.getSettings().tally || app.engine.isTrialActive) return;
      prompt.classList.remove('active'); app.advanceTally();
    };
    prompt.addEventListener('click', advance);
    prompt.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); advance(); } });
    // The main app listener handles Space first; this is a guarded fallback if
    // the browser consumed that action and the prompt remains visible.
    window.addEventListener('keydown', function (e) {
      if (e.repeat || (e.code !== 'Space' && e.key !== ' ' && e.key !== 'Spacebar')) return;
      if (!prompt.classList.contains('active') || !prompt.textContent.toUpperCase().includes('PRESS SPACE')) return;
      e.preventDefault(); advance();
    }, true);
    if (window.MutationObserver) new MutationObserver(function () { if (prompt.textContent.trim().toUpperCase() === 'PRESS SPACE') prompt.textContent = 'PRESS SPACE OR CLICK'; }).observe(prompt, { childList: true, characterData: true, subtree: true });
  }

  function installGridAndUIUpdates() {
    var range = document.getElementById('rng-grid-scale');
    if (range) { range.max = '220'; range.setAttribute('aria-label', 'Grid size, up to 220 percent'); var hint = range.closest('.control-row')?.querySelector('.control-label small'); if (hint) hint.textContent = 'Enlarge the complete grid and its images to fit your screen.'; }
    var add = document.getElementById('btn-add-custom-word'); if (add) add.title = 'Add word (or press Enter)';
  }

  function start() {
    installStyles(); installGridAndUIUpdates(); installAmbientSoundPicker(); installAmbientTrackPlayerWhenReady(); addVoicePreview(); installTallyFix();
    readWords().then(function () {
      installCustomWords();
      var select = document.getElementById('sel-bg-audio');
      if (typeof AffectiveAudio !== 'undefined') AffectiveAudio.setSelectedTracks(chosenTracks);
      renderWords();
    });
  }
  function installAmbientTrackPlayerWhenReady() {
    if (typeof AffectiveAudio !== 'undefined') installTrackPlayer();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
