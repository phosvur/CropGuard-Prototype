// app.js
// Main entry point — wires UI to camera, upload, and inference utilities

// ── DOM refs ────────────────────────────────────────────────────────────────
const cameraBtn       = document.getElementById('cameraBtn');
const captureBtn      = document.getElementById('captureBtn');
const fileInput       = document.getElementById('fileInput');
const previewImg      = document.getElementById('previewImg');
const videoFeed       = document.getElementById('videoFeed');
const captureCanvas   = document.getElementById('captureCanvas');
const previewPlaceholder = document.getElementById('previewPlaceholder');
const resultsBody     = document.getElementById('resultsBody');
const statusBadge     = document.getElementById('statusBadge');
const statusText      = document.getElementById('statusText');
const offlineBanner   = document.getElementById('offlineBanner');

// ── State ───────────────────────────────────────────────────────────────────
let cameraActive = false;

// ── Status helpers ───────────────────────────────────────────────────────────
function setStatus(state, message) {
  statusText.textContent = message;
  statusBadge.className = `status-badge ${state}`; // 'ready' | 'error' | ''
}

function showError(message) {
  resultsBody.innerHTML = `<p style="color:var(--red);font-family:var(--font-mono);font-size:.85rem;">⚠ ${message}</p>`;
}

// ── Preview helpers ──────────────────────────────────────────────────────────
function showImage(src) {
  // Stop camera if running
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

// ── Results rendering ────────────────────────────────────────────────────────
function renderResults(predictions) {
  resultsBody.innerHTML = '';
  predictions.forEach(({ label, confidence }) => {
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
}

// ── Camera flow ──────────────────────────────────────────────────────────────
async function startCamera() {
  try {
    showVideo();
    await Camera.start(videoFeed);
    cameraActive = true;
    cameraBtn.classList.add('hidden');
    captureBtn.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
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
  await runInference(previewImg);
}

// ── Upload flow ──────────────────────────────────────────────────────────────
async function handleFileSelect(e) {
  const file = e.target.files[0];
  if (!file) return;

  try {
    const dataUrl = await Upload.readFile(file);
    showImage(dataUrl);

    // Wait for image to actually render before inference reads its pixels
    previewImg.onload = () => runInference(previewImg);
  } catch (err) {
    showError(err.message);
  }

  // Reset input so the same file can be selected again
  fileInput.value = '';
}

// ── Inference flow ───────────────────────────────────────────────────────────
async function runInference(imgEl) {
  if (!Inference.isReady()) {
    showError('Model not ready yet. Please wait.');
    return;
  }

  resultsBody.innerHTML = `<p style="font-family:var(--font-mono);font-size:.82rem;color:var(--text-muted);">⏳ Analysing…</p>`;

  try {
    const predictions = await Inference.predict(imgEl);
    renderResults(predictions);
  } catch (err) {
    showError(`Inference failed: ${err.message}`);
  }
}

// ── Offline detection ─────────────────────────────────────────────────────────
function updateOfflineStatus() {
  if (!navigator.onLine) {
    offlineBanner.classList.remove('hidden');
  } else {
    offlineBanner.classList.add('hidden');
  }
}

window.addEventListener('online',  updateOfflineStatus);
window.addEventListener('offline', updateOfflineStatus);
updateOfflineStatus();

// ── Service Worker registration ───────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js')
    .then(() => console.log('[SW] Registered'))
    .catch(err => console.warn('[SW] Registration failed:', err));
}

// ── Event listeners ───────────────────────────────────────────────────────────
cameraBtn.addEventListener('click', startCamera);
captureBtn.addEventListener('click', captureAndInfer);
fileInput.addEventListener('change', handleFileSelect);

// ── Init ──────────────────────────────────────────────────────────────────────
(async () => {
  setStatus('', 'Loading model…');
  try {
    await Inference.loadModel();
    setStatus('ready', 'Model ready');
  } catch (err) {
    setStatus('error', 'Model failed');
    showError(`Could not load model: ${err.message}`);
  }
})();
