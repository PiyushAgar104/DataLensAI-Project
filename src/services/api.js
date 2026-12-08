import { supabase } from './supabase';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL
  ?? (import.meta.env.DEV ? 'http://localhost:8000' : '')
).replace(/\/$/, '');

async function request(path, options = {}) {
  const headers = { 'Cache-Control': 'no-cache', ...(options.headers || {}) };
  if (supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(error.message);
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    cache: 'no-store',
    ...options,
    headers: {
      ...headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || `Request failed with status ${response.status}`);
  }
  return payload;
}

export function uploadDataset(files, signal) {
  const formData = new FormData();
  const selectedFiles = Array.isArray(files) ? files : [files];
  selectedFiles.forEach((file) => formData.append('files', file));
  return request('/api/datasets/upload', { method: 'POST', body: formData, signal });
}

export function getDatasetHistory() {
  return request('/api/datasets');
}

export function getDatasetProfile(datasetId) {
  return request(`/api/datasets/${encodeURIComponent(datasetId)}`);
}

export function askDataset(datasetId, question, history = []) {
  return request(`/api/datasets/${datasetId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  });
}

export function forecastDataset(datasetId, requestBody) {
  return request(`/api/datasets/${datasetId}/forecast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
}
