// utils/inference.js
// Real MobileNet inference using TensorFlow.js
// Phase 5 — replaces the stub from Phase 1

const Inference = (() => {
  let model = null;
  let ready = false;
  let modelSizeBytes = 0;

  // MobileNet model manifest URL — we fetch this to calculate model size
  // jsdelivr mirrors the TF.js model storage format
  const MODEL_BASE = 'https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/';
  const MANIFEST_URL = MODEL_BASE + 'model.json';

  /**
   * Fetch the model manifest and sum up the weights file sizes.
   * MobileNet's model.json lists all weight shard filenames + byte counts.
   * @returns {Promise<number>} total bytes
   */
  async function fetchModelSize() {
    try {
      const res = await fetch(MANIFEST_URL);
      const manifest = await res.json();
      // manifest.weightsManifest is an array of groups,
      // each with a .weights array containing {shape, dtype} entries
      // and a .paths array of filenames.
      // The actual byte size = sum of all weight tensor byte counts.
      let total = 0;
      for (const group of manifest.weightsManifest) {
        for (const weight of group.weights) {
          const elems = weight.shape.reduce((a, b) => a * b, 1);
          const bytesPerElem = weight.dtype === 'float32' ? 4
                             : weight.dtype === 'int32'   ? 4
                             : weight.dtype === 'bool'    ? 1
                             : 4;
          total += elems * bytesPerElem;
        }
      }
      return total;
    } catch {
      return 0; // non-fatal — metrics will show 0
    }
  }

  /**
   * Load the MobileNet model via TF.js.
   * Uses a lightweight variant (version 1, alpha 0.25) — ~1MB weights.
   * @returns {Promise<void>}
   */
  async function loadModel() {
    if (!window.mobilenet) {
      throw new Error('MobileNet library not loaded. Check your internet connection for first load.');
    }

    // version 1, alpha 0.25 = smallest/fastest MobileNet variant
    // version 2, alpha 1.0 = most accurate but ~14MB
    // Good tradeoff for a prototype: start small, upgrade if accuracy insufficient
    model = await mobilenet.load({ version: 1, alpha: 0.25 });
    ready = true;

    // Fetch model size for metrics (best-effort)
    modelSizeBytes = await fetchModelSize();
    console.log(`[Inference] MobileNet loaded. Estimated weight size: ${(modelSizeBytes / 1024 / 1024).toFixed(2)} MB`);
  }

  /**
   * Run inference on an image element.
   * Returns top 3 predictions normalized to our {label, confidence} format.
   * @param {HTMLImageElement} imgEl
   * @returns {Promise<Array<{label: string, confidence: number}>>}
   */
  async function predict(imgEl) {
    if (!ready || !model) throw new Error('Model not loaded yet.');

    // classify() handles all preprocessing internally:
    // resizes to 224x224, normalizes pixels to [-1, 1], runs forward pass
    const raw = await model.classify(imgEl, 3); // top 3 results

    // MobileNet returns [{className, probability}]
    // Map to our internal format
    return raw.map(r => ({
      label: formatLabel(r.className),
      confidence: r.probability,
    }));
  }

  /**
   * MobileNet class names are sometimes comma-separated variants
   * e.g. "tabby, tabby cat" — trim to the first, capitalise.
   * @param {string} raw
   * @returns {string}
   */
  function formatLabel(raw) {
    const first = raw.split(',')[0].trim();
    return first.charAt(0).toUpperCase() + first.slice(1);
  }

  function isReady() { return ready; }

  /**
   * Returns estimated model weight size in bytes.
   * Available after loadModel() resolves.
   * @returns {number}
   */
  function getModelSizeBytes() { return modelSizeBytes; }

  return { loadModel, predict, isReady, getModelSizeBytes };
})();
