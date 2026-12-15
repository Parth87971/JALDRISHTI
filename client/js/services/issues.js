import { api } from '../core/api.js';

/**
 * Submit a new issue report. `body` should include title, category, severity,
 * description, lat, lng, address, wardId?, images[].
 */
export async function createIssue(body) {
  const res = await api.post('/issues', body, { skipErrorToast: true });
  return res.data.data.issue;
}

/**
 * Fetch the authenticated user's own issue reports.
 */
export async function getMyIssues({ page = 1, limit = 20, status, category } = {}) {
  const params = { page, limit };
  if (status) params.status = status;
  if (category) params.category = category;
  const res = await api.get('/issues/my/reports', { params });
  return { issues: res.data.data.issues, meta: res.data.meta };
}

/**
 * Fetch the public list of issues.
 */
export async function listPublicIssues(params = {}) {
  const res = await api.get('/issues', { params });
  return { issues: res.data.data.issues, meta: res.data.meta };
}

export async function getIssue(issueId) {
  const response = await api.get(`/issues/${encodeURIComponent(issueId)}`);
  return response.data.data.issue;
}

export async function getIssueHistory(issueId) {
  const response = await api.get(`/issues/${encodeURIComponent(issueId)}/history`);
  return response.data.data.history || [];
}

/**
 * Get a Cloudinary signed upload signature from the backend.
 */
export async function getUploadSignature() {
  const res = await api.get('/uploads/signature', { skipErrorToast: true });
  return res.data.data;
}

/**
 * Upload a file directly to Cloudinary using a signed payload.
 * Returns Cloudinary metadata for server-side verification or throws.
 * @param {File} file
 * @param {{ signature, timestamp, cloudName, apiKey, folder, eager, allowedFormats, maxFileSize }} sig
 * @param {(pct: number) => void} [onProgress]
 */
export async function uploadToCloudinary(file, sig, onProgress) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', sig.apiKey);
  formData.append('timestamp', sig.timestamp);
  formData.append('signature', sig.signature);
  formData.append('folder', sig.folder);
  formData.append('eager', sig.eager);
  formData.append('allowed_formats', sig.allowedFormats);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`
    );

    if (onProgress) {
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
      });
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let data;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          reject(new Error('Cloudinary returned an invalid upload response'));
          return;
        }
        if (
          !data.secure_url ||
          !data.public_id ||
          !Number.isInteger(data.width) ||
          !Number.isInteger(data.height) ||
          !Number.isInteger(data.bytes) ||
          typeof data.format !== 'string'
        ) {
          reject(new Error('Cloudinary returned incomplete image metadata'));
          return;
        }
        resolve({
          url: data.secure_url,
          publicId: data.public_id,
          width: data.width,
          height: data.height,
          format: data.format,
          bytes: data.bytes,
        });
      } else {
        reject(new Error(`Cloudinary upload failed: ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during image upload'));
    xhr.onabort = () => reject(new Error('Image upload was cancelled'));
    xhr.send(formData);
  });
}
