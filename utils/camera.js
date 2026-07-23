// utils/camera.js
// Handles camera access, live preview, and frame capture

const Camera = (() => {
  let stream = null;

  /**
   * Start camera and show live video feed.
   * @param {HTMLVideoElement} videoEl
   * @returns {Promise<void>}
   */
  async function start(videoEl) {
    // mediaDevices is only available in secure contexts (localhost or HTTPS)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Camera unavailable. Open the app via http://localhost:3000 (not an IP address), or deploy to HTTPS.'
      );
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, // prefer rear camera on mobile
        audio: false,
      });
      videoEl.srcObject = stream;
      await videoEl.play();
    } catch (err) {
      if (err.name === 'NotAllowedError') {
        throw new Error('Camera permission denied. Please allow camera access and try again.');
      } else if (err.name === 'NotFoundError') {
        throw new Error('No camera found on this device.');
      } else {
        throw new Error(`Camera error: ${err.message}`);
      }
    }
  }

  /**
   * Stop the active camera stream.
   */
  function stop() {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }
  }

  /**
   * Capture current video frame to a canvas and return as a data URL.
   * @param {HTMLVideoElement} videoEl
   * @param {HTMLCanvasElement} canvasEl
   * @returns {string} image data URL
   */
  function capture(videoEl, canvasEl) {
    canvasEl.width = videoEl.videoWidth;
    canvasEl.height = videoEl.videoHeight;
    const ctx = canvasEl.getContext('2d');
    ctx.drawImage(videoEl, 0, 0);
    return canvasEl.toDataURL('image/jpeg', 0.92);
  }

  return { start, stop, capture };
})();
