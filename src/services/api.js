
import { supabase } from '../lib/supabase';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL
  ?? (import.meta.env.DEV ? 'http://localhost:8000' : '')
).replace(/\/$/, '');

async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message || 'Unable to verify your login session.');
  }

  const token = data?.session?.access_token;

  if (!token) {
    throw new Error('Please sign in to continue.');
  }

  return token;
}

async function request(path, options = {}) {
  const token = await getAccessToken();

  const response = await fetch(`${API_BASE_URL}${path}`, {
    cache: 'no-store',
    ...options,
    headers: {
      'Cache-Control': 'no-cache',
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      payload.detail || `Request failed with status ${response.status}`
    );
  }

  return payload;
}

export function uploadDataset(files, signal, onProgress = () => {}) {
  const formData = new FormData();
  const selectedFiles = Array.isArray(files) ? files : [files];

  selectedFiles.forEach((file) => {
    formData.append('files', file);
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    const cleanup = () => {
      signal?.removeEventListener('abort', handleAbort);
    };

    const handleAbort = () => xhr.abort();

    xhr.open('POST', `${API_BASE_URL}/api/datasets/upload`);
    xhr.setRequestHeader('Cache-Control', 'no-cache');

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 90));
      }
    });

    xhr.addEventListener('load', () => {
      cleanup();

      let payload = {};

      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error('The server returned an invalid upload response.'));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new Error(payload.detail || `Upload failed with status ${xhr.status}.`)
        );
        return;
      }

      onProgress(100);
      resolve(payload);
    });

    xhr.addEventListener('error', () => {
      cleanup();
      reject(
        new Error(
          'Could not reach the analysis API. Check the API URL and network connection.'
        )
      );
    });

    xhr.addEventListener('abort', () => {
      cleanup();
      reject(new DOMException('Upload aborted.', 'AbortError'));
    });

    signal?.addEventListener('abort', handleAbort, { once: true });

    if (signal?.aborted) {
      handleAbort();
      return;
    }

    getAccessToken()
      .then((token) => {
        if (signal?.aborted) {
          handleAbort();
          return;
        }

        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.send(formData);
      })
      .catch((error) => {
        cleanup();
        reject(error);
      });
  });
}

export function profileDataset(datasetId, filters = {}, worksheet = null) {
  return request(`/api/datasets/${datasetId}/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters, worksheet }),
  });
}

export function askDataset(
  datasetId,
  question,
  history = [],
  filters = {},
  worksheet = null
) {
  return request(`/api/datasets/${datasetId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history, filters, worksheet }),
  });
}

export function forecastDataset(
  datasetId,
  requestBody,
  filters = {},
  worksheet = null
) {
  return request(`/api/datasets/${datasetId}/forecast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...requestBody, filters, worksheet }),
  });
}

export function consumeAnalysis(datasetId) {
  return request(`/api/datasets/${datasetId}/consume`, {
    method: 'POST',
  });
}

export function getAccountUsage() {
  return request('/api/account/usage', {
    method: 'GET',
  });
}
