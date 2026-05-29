// utils/upload.js
// Handles file input reading and validation

const Upload = (() => {
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_SIZE_MB = 10;

  /**
   * Read a File object and return a data URL.
   * @param {File} file
   * @returns {Promise<string>} data URL
   */
  function readFile(file) {
    return new Promise((resolve, reject) => {
      // Validate type
      if (!ALLOWED_TYPES.includes(file.type)) {
        return reject(new Error(`Unsupported file type: ${file.type}. Please upload a JPEG, PNG, or WebP image.`));
      }

      // Validate size
      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        return reject(new Error(`File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max is ${MAX_SIZE_MB} MB.`));
      }

      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
  }

  return { readFile };
})();
