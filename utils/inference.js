// utils/inference.js
// CropGuard — per-crop disease classifier (MobileNetV2, graph model format)
// Now supports multiple crops: each crop has its own model.json + weight
// shards + labels.json + treatments.json under models/<crop>/.

const Inference = (() => {
  let model        = null;
  let labels       = null;
  let treatments   = null;
  let ready        = false;
  let modelBytes   = 0;
  let currentCrop  = null;

  function urlsFor(crop) {
    const base = `./models/${crop}`;
    return {
      model:      `${base}/model.json`,
      labels:     `${base}/labels.json`,
      treatments: `${base}/treatments.json`,
    };
  }

  /**
   * Load a specific crop's model, labels, and treatment data.
   * Safe to call again with a different crop — disposes the previously
   * loaded model first so it doesn't linger in GPU/WASM memory.
   * @param {string} crop - e.g. 'rice' or 'cassava' (must match a folder in models/)
   */
  async function loadModel(crop) {
    if (!window.tf) throw new Error('TensorFlow.js not loaded.');

    ready = false;
    const urls = urlsFor(crop);

    // Load labels and treatments in parallel — both are small files
    const [labelsRes, treatmentsRes] = await Promise.all([
      fetch(urls.labels),
      fetch(urls.treatments),
    ]);
    if (!labelsRes.ok)     throw new Error(`Could not load labels for "${crop}" (${labelsRes.status})`);
    if (!treatmentsRes.ok) throw new Error(`Could not load treatments for "${crop}" (${treatmentsRes.status})`);

    labels     = await labelsRes.json();
    treatments = await treatmentsRes.json();
    console.log(`[Inference] Labels loaded for ${crop}:`, labels);
    console.log(`[Inference] Treatments loaded for ${crop}:`, Object.keys(treatments));

    // Free the previous crop's model from memory before loading the new one
    if (model) {
      model.dispose();
      model = null;
    }

    model = await tf.loadGraphModel(urls.model);
    console.log(`[Inference] Model loaded for ${crop}`);

    // Warmup — prevents slow first inference
    const warmup = tf.zeros([1, 224, 224, 3]);
    const warmupOut = await model.executeAsync({ inputs: warmup });
    warmup.dispose();
    if (Array.isArray(warmupOut)) warmupOut.forEach(t => t.dispose());
    else warmupOut.dispose();
    console.log('[Inference] Warmup complete');

    // Estimate model size from weights manifest
    const manifestRes = await fetch(urls.model);
    const manifest    = await manifestRes.json();
    modelBytes = (manifest.weightsManifest || [])
      .flatMap(g => g.weights || [])
      .reduce((sum, w) => {
        const elems = (w.shape || [1]).reduce((a, b) => a * b, 1);
        const bytes = w.dtype === 'float32' ? 4
                    : w.dtype === 'int32'   ? 4 : 1;
        return sum + elems * bytes;
      }, 0);

    currentCrop = crop;
    ready = true;
  }

  async function predict(imgEl) {
    if (!ready || !model) throw new Error('Model not loaded yet.');

    // Preprocess: resize to 224x224, normalise to [0,1], add batch dim
    const tensor = tf.tidy(() =>
      tf.browser.fromPixels(imgEl)
        .resizeBilinear([224, 224])
        .toFloat()
        .div(255.0)
        .expandDims(0)
    );

    // Run inference with named input matching the SavedModel signature
    const output = await model.executeAsync({ inputs: tensor });
    tensor.dispose();

    const outputTensor = Array.isArray(output) ? output[0] : output;
    const predictions  = await outputTensor.data();
    if (Array.isArray(output)) output.forEach(t => t.dispose());
    else output.dispose();

    // Map index → label + treatment, sort by confidence, return top 3
    return Object.entries(labels)
      .map(([idx, name]) => ({
        label:      name,
        confidence: Math.min(1, Math.max(0, predictions[parseInt(idx)])),
        treatment:  treatments[name] || null,
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);
  }

  function isReady()           { return ready; }
  function getModelSizeBytes() { return modelBytes; }
  function getCurrentCrop()    { return currentCrop; }

  return { loadModel, predict, isReady, getModelSizeBytes, getCurrentCrop };
})();