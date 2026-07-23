// utils/metrics.js
// Measures and displays feasibility metrics + answers prototype questions.
// Called by app.js at key moments: after model load, after inference, after caching.

const Metrics = (() => {

  // ── Thresholds for verdicts ────────────────────────────────────────────────
  const THRESHOLDS = {
    modelSize: {
      good: 10,   // MB — under 10MB is great for mobile
      warn: 25,   // MB — under 25MB is acceptable
    },
    loadTime: {
      good: 3000,  // ms
      warn: 8000,  // ms
    },
    inferenceSpeed: {
      good: 500,   // ms — under 500ms feels instant
      warn: 2000,  // ms — under 2s is acceptable
    },
    cacheSize: {
      good: 30,    // MB
      warn: 60,    // MB
    },
  };

  // ── Internal state ──────────────────────────────────────────────────────────
  const state = {
    modelSizeMB: null,
    loadTimeMs: null,
    inferenceSpeedMs: null,
    cacheSizeMB: null,
  };

  // ── DOM helpers ─────────────────────────────────────────────────────────────
  function getCard(id) { return document.getElementById(id); }

  function updateCard(cardId, rawValue, displayValue, verdict, hintText) {
    const card = getCard(cardId);
    if (!card) return;
    card.querySelector('.metric-value').textContent = displayValue;
    card.querySelector('.metric-name'); // already set in HTML

    const verdictEl = card.querySelector('.metric-verdict');
    if (hintText) {
      verdictEl.textContent = hintText;
      verdictEl.classList.remove('hidden');
    }

    // Color the card based on verdict
    card.classList.remove('has-value', 'warn', 'bad');
    if (verdict === 'good') card.classList.add('has-value');
    else if (verdict === 'warn') card.classList.add('warn');
    else if (verdict === 'bad') card.classList.add('bad');
  }

  function gradeValue(value, thresholds) {
    if (value <= thresholds.good) return 'good';
    if (value <= thresholds.warn) return 'warn';
    return 'bad';
  }

  // ── Feasibility question helpers ────────────────────────────────────────────
  function setFQ(id, answer) {
    const el = document.getElementById(id);
    if (!el) return;
    const answerEl = el.querySelector('.fq-answer');
    answerEl.textContent = answer; // 'YES' | 'NO' | 'PARTIAL'
    answerEl.className = 'fq-answer';
    if (answer === 'YES') answerEl.classList.add('yes');
    else if (answer === 'NO') answerEl.classList.add('no');
    else answerEl.classList.add('warn'); // PARTIAL / CHECKING
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  /**
   * Record model size in bytes and update display.
   * Call this right after model loads — pass total bytes of all model files.
   * @param {number} bytes
   */
  function recordModelSize(bytes) {
    const mb = bytes / (1024 * 1024);
    state.modelSizeMB = mb;
    const verdict = gradeValue(mb, THRESHOLDS.modelSize);
    const hint = verdict === 'good' ? 'ideal for mobile'
               : verdict === 'warn' ? 'acceptable on wifi'
               : 'may be too large for mobile';
    updateCard('metricModelSize', mb, `${mb.toFixed(1)} MB`, verdict, hint);

    setFQ('fqModelSize', mb <= THRESHOLDS.modelSize.warn ? 'YES' : 'NO');
    _updatePerformanceVerdict();
  }

  /**
   * Record model load time in milliseconds.
   * Call this with the duration between loadModel() start and finish.
   * @param {number} ms
   */
  function recordLoadTime(ms) {
    state.loadTimeMs = ms;
    const verdict = gradeValue(ms, THRESHOLDS.loadTime);
    const hint = verdict === 'good' ? 'fast load'
               : verdict === 'warn' ? 'acceptable'
               : 'slow — consider quantized model';
    updateCard('metricLoadTime', ms, `${(ms / 1000).toFixed(2)}s`, verdict, hint);
    _updatePerformanceVerdict();
  }

  /**
   * Record a single inference duration in milliseconds.
   * Call this after each predict() call.
   * @param {number} ms
   */
  function recordInferenceSpeed(ms) {
    state.inferenceSpeedMs = ms;
    const verdict = gradeValue(ms, THRESHOLDS.inferenceSpeed);
    const hint = verdict === 'good' ? 'real-time capable'
               : verdict === 'warn' ? 'usable'
               : 'too slow for real-time';
    updateCard('metricInferenceSpeed', ms, `${ms.toFixed(0)}ms`, verdict, hint);
    _updatePerformanceVerdict();
  }

  /**
   * Measure current cache storage usage and update display.
   * Call this after service worker caches the model files.
   * @returns {Promise<void>}
   */
  async function measureCacheSize() {
    try {
      if (!navigator.storage || !navigator.storage.estimate) {
        updateCard('metricCacheSize', 0, 'N/A', 'warn', 'API not supported');
        return;
      }
      const { usage } = await navigator.storage.estimate();
      const mb = usage / (1024 * 1024);
      state.cacheSizeMB = mb;
      const verdict = gradeValue(mb, THRESHOLDS.cacheSize);
      const hint = verdict === 'good' ? 'fits comfortably on device'
                 : verdict === 'warn' ? 'acceptable'
                 : 'large — consider lighter model';
      updateCard('metricCacheSize', mb, `${mb.toFixed(1)} MB`, verdict, hint);

      setFQ('fqModelCache', 'YES'); // if we can measure it, caching works
    } catch (err) {
      updateCard('metricCacheSize', 0, 'Error', 'bad', err.message);
    }
  }

  /**
   * Mark offline ML capability as confirmed.
   * Call this when inference succeeds while navigator.onLine === false.
   */
  function confirmOfflineML() {
    setFQ('fqOfflineML', 'YES');
  }

  /**
   * Mark camera offline capability.
   * Call this when camera is successfully opened while offline.
   * @param {boolean} works
   */
  function confirmCameraOffline(works) {
    setFQ('fqCamera', works ? 'YES' : 'NO');
  }

  // ── Internal: update performance verdict from all sub-metrics ───────────────
  function _updatePerformanceVerdict() {
    const { loadTimeMs, inferenceSpeedMs, modelSizeMB } = state;
    if (loadTimeMs === null || inferenceSpeedMs === null) return; // not enough data yet

    const loadOk  = loadTimeMs <= THRESHOLDS.loadTime.warn;
    const inferOk = inferenceSpeedMs <= THRESHOLDS.inferenceSpeed.warn;
    const sizeOk  = modelSizeMB === null || modelSizeMB <= THRESHOLDS.modelSize.warn;

    if (loadOk && inferOk && sizeOk) setFQ('fqPerformance', 'YES');
    else if (loadOk || inferOk)       setFQ('fqPerformance', 'PARTIAL');
    else                              setFQ('fqPerformance', 'NO');
  }

  function getPerformanceVerdict() {
    const { loadTimeMs, inferenceSpeedMs } = state;
    if (loadTimeMs === null || inferenceSpeedMs === null) return null;
    const loadOk  = loadTimeMs <= THRESHOLDS.loadTime.warn;
    const inferOk = inferenceSpeedMs <= THRESHOLDS.inferenceSpeed.warn;
    return (loadOk && inferOk) ? 'YES' : (loadOk || inferOk) ? 'PARTIAL' : 'NO';
  }

  return {
    recordModelSize,
    recordLoadTime,
    recordInferenceSpeed,
    measureCacheSize,
    confirmOfflineML,
    confirmCameraOffline,
    getPerformanceVerdict,
  };
})();
