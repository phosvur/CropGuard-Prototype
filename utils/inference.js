// utils/inference.js
// ML model loading and prediction — STUB for Phase 1
// Will be filled in during Phase 5

const Inference = (() => {
  let model = null;
  let ready = false;

  /**
   * Load the TensorFlow.js model.
   * Currently a stub — will load MobileNet in Phase 5.
   * @returns {Promise<void>}
   */
  async function loadModel() {
    // TODO Phase 5: replace with real model load
    // e.g. model = await mobilenet.load();
    console.log('[Inference] Model loading stubbed — Phase 5 will implement this.');
    await new Promise(r => setTimeout(r, 500)); // simulate async
    ready = true;
  }

  /**
   * Run inference on an image element.
   * @param {HTMLImageElement} imgEl
   * @returns {Promise<Array<{label: string, confidence: number}>>}
   */
  async function predict(imgEl) {
    if (!ready) throw new Error('Model not loaded yet.');

    // TODO Phase 5: replace with real prediction
    // e.g. const predictions = await model.classify(imgEl);
    console.log('[Inference] Prediction stubbed — returning dummy data.');
    return [
      { label: 'Stub result A', confidence: 0.75 },
      { label: 'Stub result B', confidence: 0.18 },
      { label: 'Stub result C', confidence: 0.07 },
    ];
  }

  function isReady() { return ready; }

  return { loadModel, predict, isReady };
})();
