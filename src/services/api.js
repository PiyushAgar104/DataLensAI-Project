
import { supabase } from '../lib/supabase';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.DEV ? 'http://localhost:8000' : '')
).replace(/\/$/, '');

function errorMessage(detail, fallback) {
  if (typeof detail === 'string') return detail;
  const message = detail?.message || detail?.detail || fallback;
  return detail?.validation_status
    ? `${detail.validation_status}: ${message}`
    : message;
}

async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message || 'Unable to verify login session.');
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
      errorMessage(payload.detail, `Request failed with status ${response.status}`)
    );
  }

  return payload;
}

async function requestDownload(path, options = {}) {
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

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(
      errorMessage(payload.detail, `Request failed with status ${response.status}`)
    );
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const filename = disposition.match(/filename="([^"]+)"/i)?.[1] || 'datalensai-export';
  return { blob: await response.blob(), filename };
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
        onProgress(Math.round((event.loaded / event.total) * 100));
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
          new Error(
            errorMessage(payload.detail, `Upload failed with status ${xhr.status}.`)
          )
        );
        return;
      }

      onProgress(100);
      resolve(payload);
    });

    xhr.addEventListener('error', () => {
      cleanup();
      reject(
        new Error('Could not reach the analysis API. Check the API URL.')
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

export function getAIChatStatus() {
  return request('/api/account/ai-chat-status', { method: 'GET' });
}

export function getSubscriptionPaymentDetails() {
  return request('/api/subscription/payment-details', { method: 'GET' });
}

export function createUpiPaymentRequest(plan, utr, screenshot) {
  const formData = new FormData();
  formData.append('plan', plan);
  formData.append('utr', utr);
  if (screenshot) formData.append('screenshot', screenshot);
  return request('/api/subscription/payment-requests', {
    method: 'POST',
    body: formData,
  });
}

export function getUpiPaymentRequests() {
  return request('/api/subscription/payment-requests', { method: 'GET' });
}

export function getAdminAccess() {
  return request('/api/admin/access', { method: 'GET' });
}

export function getAdminPaymentRequests() {
  return request('/api/admin/payment-requests', { method: 'GET' });
}

export function decideUpiPaymentRequest(requestId, decision, reviewNote = '') {
  return request(
    `/api/admin/payment-requests/${encodeURIComponent(requestId)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, review_note: reviewNote }),
    }
  );
}

export async function getAdminPaymentEvidence(requestId) {
  const token = await getAccessToken();
  const response = await fetch(
    `${API_BASE_URL}/api/admin/payment-requests/${encodeURIComponent(requestId)}/evidence`,
    {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(
      errorMessage(payload.detail, `Request failed with status ${response.status}`)
    );
  }
  return response.blob();
}

export function cancelSubscription() {
  return request('/api/subscription/cancel', {
    method: 'POST',
  });
}

export function getBillingHistory() {
  return request('/api/subscription/history', {
    method: 'GET',
  });
}

export function runAutoML(datasetId, requestBody) {
  return request(`/api/datasets/${datasetId}/automl`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
}

export function getDatasetHistory() {
  return request('/api/account/history', { method: 'GET' });
}

export function getSavedReports() {
  return request('/api/reports/saved', { method: 'GET' });
}

export function saveSavedReport(report) {
  return request('/api/reports/saved', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
  });
}

export function deleteSavedReport(reportId) {
  return request(`/api/reports/saved/${encodeURIComponent(reportId)}`, {
    method: 'DELETE',
  });
}

export function exportDataset(datasetId, kind, format, payload) {
  return requestDownload(`/api/datasets/${encodeURIComponent(datasetId)}/exports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, format, payload }),
  });
}

export function getSubscriptionInvoices() {
  return request('/api/subscription/invoices', { method: 'GET' });
}

export function downloadInvoice(invoiceNumber) {
  return requestDownload(
    `/api/subscription/invoices/${encodeURIComponent(invoiceNumber)}/download`,
    { method: 'GET' }
  );
}
