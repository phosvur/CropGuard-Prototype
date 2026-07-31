// utils/inference.js
// CropGuard — Rice disease classifier (MobileNetV2, 4 classes)
// Graph model format exported via tensorflowjs_converter

const Inference = (() => {
  let model      = null;
  let labels     = null;
  let treatments = null;
  let ready      = false;
  let modelBytes = 0;

  const MODEL_URL      = './models/model.json';
  const LABELS_URL     = './models/labels.json';
  const TREATMENTS_URL = './models/treatments.json';

  async function loadModel() {
    if (!window.tf) throw new Error('TensorFlow.js not loaded.');

    // Load labels and treatments in parallel — both are small files
    const [labelsRes, treatmentsRes] = await Promise.all([
      fetch(LABELS_URL),
      fetch(TREATMENTS_URL),
    ]);
    labels     = await labelsRes.json();
    treatments = await treatmentsRes.json();
    console.log('[Inference] Labels loaded:', labels);
    console.log('[Inference] Treatments loaded for:', Object.keys(treatments));

    // Load graph model from local models/ folder
    model = await tf.loadGraphModel(MODEL_URL);
    console.log('[Inference] Model loaded');

    // Warmup — prevents slow first inference
    const warmup = tf.zeros([1, 224, 224, 3]);
    const warmupOut = await model.executeAsync({ inputs: warmup });
    warmup.dispose();
    if (Array.isArray(warmupOut)) warmupOut.forEach(t => t.dispose());
    else warmupOut.dispose();
    console.log('[Inference] Warmup complete');

    // Estimate model size from weights manifest
    const manifestRes = await fetch(MODEL_URL);
    const manifest    = await manifestRes.json();
    modelBytes = (manifest.weightsManifest || [])
      .flatMap(g => g.weights || [])
      .reduce((sum, w) => {
        const elems = (w.shape || [1]).reduce((a, b) => a * b, 1);
        const bytes = w.dtype === 'float32' ? 4
                    : w.dtype === 'int32'   ? 4 : 1;
        return sum + elems * bytes;
      }, 0);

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

  return { loadModel, predict, isReady, getModelSizeBytes };
})();