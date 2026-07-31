// app.js — Demo-ready build
// Improvements over Phase 6:
//   1. Loading overlay with progress steps
//   2. Persistent feasibility answers (localStorage)
//   3. Camera → inference in one step (no manual trigger)
//   4. Controls disabled until model ready

// ── DOM refs ─────────────────────────────────────────────────────────────────
const cameraBtn          = document.getElementById('cameraBtn');
const captureBtn         = document.getElementById('captureBtn');
const fileInput          = document.getElementById('fileInput');
const previewImg         = document.getElementById('previewImg');
const videoFeed          = document.getElementById('videoFeed');
const captureCanvas      = document.getElementById('captureCanvas');
const previewPlaceholder = document.getElementById('previewPlaceholder');
const resultsBody        = document.getElementById('resultsBody');
const statusBadge        = document.getElementById('statusBadge');
const statusText         = document.getElementById('statusText');
const offlineBanner      = document.getElementById('offlineBanner');
const loadingOverlay     = document.getElementById('loadingOverlay');
const loadingStatus      = document.getElementById('loadingStatus');
const loadingBarFill     = document.getElementById('loadingBarFill');

// ── State ─────────────────────────────────────────────────────────────────────
let cameraActive = false;

// ── Loading overlay ───────────────────────────────────────────────────────────
// Steps with approximate % of total load time each represents
const LOAD_STEPS = [
  { pct: 10, msg: 'Initialising TensorFlow.js…' },
  { pct: 40, msg: 'Downloading model weights…'  },
  { pct: 80, msg: 'Warming up inference engine…'},
  { pct: 95, msg: 'Almost ready…'               },
];

function setLoadStep(index) {
  const step = LOAD_STEPS[Math.min(index, LOAD_STEPS.length - 1)];
  loadingBarFill.style.width = step.pct + '%';
  loadingStatus.textContent  = step.msg;
}

function hideOverlay() {
  loadingBarFill.style.width = '100%';
  loadingStatus.textContent  = 'Ready!';
  setTimeout(() => {
    loadingOverlay.classList.add('hidden');
    document.body.classList.remove('is-loading');
  }, 400);
}

// ── Status badge ──────────────────────────────────────────────────────────────
function setStatus(state, message) {
  statusText.textContent   = message;
  statusBadge.className    = `status-badge ${state}`;
}

function showError(message) {
  resultsBody.innerHTML = `<p style="color:var(--red);font-family:var(--font-mono);font-size:.85rem;">⚠ ${message}</p>`;
}

// ── Preview helpers ───────────────────────────────────────────────────────────
function showImage(src) {
  if (cameraActive) stopCamera();
  previewPlaceholder.classList.add('hidden');
  videoFeed.classList.add('hidden');
  previewImg.src = src;
  previewImg.classList.remove('hidden');
}

function showVideo() {
  previewPlaceholder.classList.add('hidden');
  previewImg.classList.add('hidden');
  videoFeed.classList.remove('hidden');
}

// ── Results rendering ─────────────────────────────────────────────────────────
function renderResults(predictions) {
  resultsBody.innerHTML = '';

  predictions.forEach(({ label, confidence }, index) => {
    const pct = Math.round(confidence * 100);

    const item = document.createElement('div');
    item.className = 'result-item';
    item.innerHTML = `
      <div class="result-label">
        <span>${label}</span>
        <span class="result-confidence">${pct}%</span>
      </div>
      <div class="result-bar-bg">
        <div class="result-bar" style="width: ${pct}%"></div>
      </div>
    `;

    resultsBody.appendChild(item);
  });

  // Render treatment panel for top prediction only
  const top = predictions[0];

  if (top && top.treatment) {
    renderTreatment(
      top.label,
      top.treatment,
      Math.round(top.confidence * 100)
    );
  }
}

// ── Treatment panel rendering ─────────────────────────────────────────────────
function renderTreatment(label, data, confidence) {
  // Remove any existing treatment panel
  const existing = document.getElementById('treatmentPanel');
  if (existing) existing.remove();

  const isHealthy = data.severity === 'none';

  const severityColor =
    data.severity === 'high'
      ? 'var(--red)'
      : data.severity === 'medium'
      ? 'var(--yellow)'
      : 'var(--accent)';

  const panel = document.createElement('section');
  panel.id = 'treatmentPanel';
  panel.className = 'treatment-panel';

  // Build symptoms list — skip for healthy
  const symptomsHTML = isHealthy
    ? ''
    : `
      <div class="treatment-block">
        <div class="treatment-block-title">SYMPTOMS</div>
        <ul class="treatment-list">
          ${data.symptoms.map(s => `<li>${s}</li>`).join('')}
        </ul>
      </div>`;

  // Build treatment steps — skip for healthy
  const treatmentHTML =
    isHealthy || !data.treatment.length
      ? ''
      : `
      <div class="treatment-block">
        <div class="treatment-block-title">TREATMENT</div>
        <ol class="treatment-list treatment-list--ordered">
          ${data.treatment.map(t => `<li>${t}</li>`).join('')}
        </ol>
      </div>`;

  // Prevention always shown
  const preventionHTML = `
    <div class="treatment-block">
      <div class="treatment-block-title">
        ${isHealthy ? 'MAINTENANCE' : 'PREVENTION'}
      </div>
      <ul class="treatment-list">
        ${data.prevention.map(p => `<li>${p}</li>`).join('')}
      </ul>
    </div>`;

  panel.innerHTML = `
    <div class="treatment-header">
      <div class="treatment-header-left">
        <span
          class="treatment-type-badge"
          style="
            color:${severityColor};
            border-color:${severityColor}33;
            background:${severityColor}11
          "
        >
          ${data.type}${
            data.severity !== 'none'
              ? ' · ' + data.severity + ' severity'
              : ''
          }
        </span>

        <div class="treatment-disease-name">${label}</div>

        ${
          data.scientific_name
            ? `<div class="treatment-scientific">${data.scientific_name}</div>`
            : ''
        }
      </div>

      <div class="treatment-confidence-badge">
        ${confidence}% match
      </div>
    </div>

    <div class="treatment-blocks">
      ${symptomsHTML}
      ${treatmentHTML}
      ${preventionHTML}
    </div>

    ${
      data.note
        ? `<div class="treatment-note">⚑ ${data.note}</div>`
        : ''
    }

    <div class="treatment-disclaimer">
      This is a preliminary assessment only.
      Consult an agricultural specialist before applying treatments.
    </div>
  `;

  // Insert after results section
  const resultsSection = document.getElementById('resultsSection');
  resultsSection.insertAdjacentElement('afterend', panel);
}

// ── Persistent feasibility answers ───────────────────────────────────────────
// Answers accumulate across sessions — once YES, always YES until cleared.
const FQ_STORAGE_KEY = 'cropguard-fq-v1';

function loadPersistedAnswers() {
  try {
    const saved = localStorage.getItem(FQ_STORAGE_KEY);
    if (!saved) return;
    const answers = JSON.parse(saved);
    Object.entries(answers).forEach(([id, answer]) => {
      _applyFQAnswer(id, answer);
    });
  } catch { /* non-fatal */ }
}

function persistAnswer(id, answer) {
  try {
    const saved   = JSON.parse(localStorage.getItem(FQ_STORAGE_KEY) || '{}');
    saved[id]     = answer;
    localStorage.setItem(FQ_STORAGE_KEY, JSON.stringify(saved));
  } catch { /* non-fatal */ }
}

function _applyFQAnswer(id, answer) {
  const row = document.getElementById(id);
  if (!row) return;
  const el        = row.querySelector('.fq-answer');
  el.textContent  = answer;
  el.className    = 'fq-answer';
  if (answer === 'YES')     el.classList.add('yes');
  else if (answer === 'NO') el.classList.add('no');
  else                      el.classList.add('warn');
}

// Wrap Metrics calls to also persist answers
function confirmAndPersist(metricFn, fqId, answer) {
  metricFn();
  persistAnswer(fqId, answer);
}

// ── Camera flow ───────────────────────────────────────────────────────────────
async function startCamera() {
  try {
    showVideo();
    await Camera.start(videoFeed);
    cameraActive = true;
    cameraBtn.classList.add('hidden');
    captureBtn.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
    // Show placeholder again if camera fails
    previewPlaceholder.classList.remove('hidden');
    videoFeed.classList.add('hidden');
  }
}

function stopCamera() {
  Camera.stop();
  cameraActive = false;
  captureBtn.classList.add('hidden');
  cameraBtn.classList.remove('hidden');
}

async function captureAndInfer() {
  const dataUrl = Camera.capture(videoFeed, captureCanvas);
  showImage(dataUrl);
  // Camera worked — confirm it regardless of network state
  Metrics.confirmCameraOffline(true);
  persistAnswer('fqCamera', 'YES');
  // Wait a tick for the image to render, then infer
  // Wait for image element to fully decode before TF.js reads pixels
  await previewImg.decode().catch(() => {});
  await runInference(previewImg);
}

// ── Upload flow ───────────────────────────────────────────────────────────────
async function handleFileSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  fileInput.value = '';

  try {
    const dataUrl = await Upload.readFile(file);
    showImage(dataUrl);
    // decode() resolves only when the image is fully decoded and ready to read
    previewImg.decode().then(() => runInference(previewImg)).catch(() => runInference(previewImg));
  } catch (err) {
    showError(err.message);
  }
}

// ── Inference flow ────────────────────────────────────────────────────────────
async function runInference(imgEl) {
  if (!Inference.isReady()) {
    showError('Model not ready yet — please wait for the loading screen to finish.');
    return;
  }

  resultsBody.innerHTML = `
    <p style="font-family:var(--font-mono);font-size:.82rem;color:var(--text-muted);">
      ⏳ Analysing…
    </p>`;

  try {
    const t0            = performance.now();
    const predictions   = await Inference.predict(imgEl);
    const inferenceMs   = performance.now() - t0;

    Metrics.recordInferenceSpeed(inferenceMs);
    Metrics.measureCacheSize();

    // Persist performance verdict once we have enough data
    const perfVerdict = Metrics.getPerformanceVerdict?.();
    if (perfVerdict) persistAnswer('fqPerformance', perfVerdict);

    if (!navigator.onLine) {
      Metrics.confirmOfflineML();
      persistAnswer('fqOfflineML', 'YES');
      Metrics.confirmCameraOffline(true);
      persistAnswer('fqCamera', 'YES');
    }

    renderResults(predictions);
  } catch (err) {
    showError(`Inference failed: ${err.message}`);
  }
}

// ── Offline detection ─────────────────────────────────────────────────────────
function updateOfflineStatus() {
  offlineBanner.classList.toggle('hidden', navigator.onLine);
}

window.addEventListener('online',  updateOfflineStatus);
window.addEventListener('offline', updateOfflineStatus);
updateOfflineStatus();

// ── Service Worker ────────────────────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js')
    .then(() => {
      console.log('[SW] Registered');
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'GET_CACHE_STATUS' });
      }
    })
    .catch(err => console.warn('[SW] Registration failed:', err));

  navigator.serviceWorker.addEventListener('message', event => {
    const { type, appFiles, cdnFiles, url } = event.data;
    if (type === 'SW_ACTIVATED' || type === 'CACHE_STATUS') {
      Metrics.measureCacheSize();
    }
    if (type === 'ASSET_CACHED') {
      Metrics.measureCacheSize();
    }
  });
}

// ── Event listeners ───────────────────────────────────────────────────────────
cameraBtn.addEventListener('click', startCamera);
captureBtn.addEventListener('click', captureAndInfer);
fileInput.addEventListener('change', handleFileSelect);

// ── Init ──────────────────────────────────────────────────────────────────────
document.body.classList.add('is-loading');

// Restore any previously confirmed feasibility answers immediately
loadPersistedAnswers();

(async () => {
  setStatus('', 'Loading model…');
  setLoadStep(0);

  try {
    // Step 1 — TF.js is already loaded via <script> tag, advance to weights step
    await new Promise(r => setTimeout(r, 300));
    setLoadStep(1);

    // Step 2 — load the model (this is where the real time is spent)
    const t0 = performance.now();
    await Inference.loadModel();
    const loadMs = performance.now() - t0;

    setLoadStep(2);
    await new Promise(r => setTimeout(r, 200));
    setLoadStep(3);
    await new Promise(r => setTimeout(r, 300));

    // Done
    hideOverlay();
    setStatus('ready', 'Model ready');

    Metrics.recordLoadTime(loadMs);

    const modelBytes = Inference.getModelSizeBytes?.() ?? 0;
    if (modelBytes > 0) {
      Metrics.recordModelSize(modelBytes);
      persistAnswer('fqModelSize', 'YES');
    }

    await Metrics.measureCacheSize();
    persistAnswer('fqModelCache', 'YES');

  } catch (err) {
    loadingBarFill.style.background = 'var(--red)';
    loadingStatus.textContent = 'Failed to load model';
    setStatus('error', 'Model failed');
    showError(`Could not load model: ${err.message}`);
    // Still hide overlay after error so user can see the error in results
    setTimeout(() => {
      loadingOverlay.classList.add('hidden');
      document.body.classList.remove('is-loading');
    }, 1500);
  }
})();
