import { authenticatedFetch } from './authClient';

const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';

async function readJson(response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || `Live replay request failed (${response.status})`);
  return body;
}

// Live weather replay status: { enabled, datasetId, running, sent, total, ... }
export async function getReplayStatus() {
  return readJson(await authenticatedFetch(`${apiBase}/replay/weather`));
}

// Start the replay. force restarts it from an empty dataset.
export async function startReplay({ force = false } = {}) {
  return readJson(await authenticatedFetch(`${apiBase}/replay/weather/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  }));
}
