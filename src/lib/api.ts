import type {
  ConnectionConfig,
  LogResult,
  LogSpendingPayload,
  Person,
  PingResult,
  SheetState,
  UpdateEntryPayload,
  UpdateOverallPayload,
} from '../types';
import {
  demoDeleteLastEntry,
  demoLogSpending,
  demoSortCurrentCycle,
  demoUpdateEntry,
  demoUpdateOverall,
  getDemoState,
} from './demoStore';

const CONFIG_STORAGE_KEY = 'finance_logger_config_v1';

export function loadConfig(): ConnectionConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
      return {
        mode: parsed.mode === 'live' && parsed.scriptUrl ? 'live' : 'demo',
        scriptUrl: parsed.scriptUrl || '',
        secret: parsed.secret || '',
        sheetUrl: parsed.sheetUrl || '',
        googlePlacesApiKey: parsed.googlePlacesApiKey || '',
        defaultPerson: parsed.defaultPerson === 'yz' ? 'yz' : 'gh',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    mode: 'demo',
    scriptUrl: '',
    secret: '',
    sheetUrl: '',
    googlePlacesApiKey: '',
    defaultPerson: 'gh',
  };
}

export function saveConfig(config: ConnectionConfig): void {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

const REQUEST_TIMEOUT_MS = 20000;

async function fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Connect to the internet to sync with Google Sheets.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out after 20s. Please check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGasGet<T>(config: ConnectionConfig, params: Record<string, string>): Promise<T> {
  const url = new URL(config.scriptUrl.trim());
  url.searchParams.set('token', config.secret);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetchWithTimeout(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Google Apps Script returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (data && data.ok === false) {
    throw new Error(data.error || 'Apps Script returned an error.');
  }
  return data;
}

async function fetchGasPost<T>(
  config: ConnectionConfig,
  payload: Record<string, unknown>
): Promise<T> {
  // IMPORTANT: text/plain avoids CORS preflight OPTIONS requests that Google Apps Script rejects.
  const res = await fetchWithTimeout(config.scriptUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret: config.secret }),
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Google Apps Script returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (data && data.ok === false) {
    throw new Error(data.error || 'Apps Script returned an error.');
  }
  return data;
}

export async function pingConnection(scriptUrl: string, secret: string): Promise<PingResult> {
  const tempConfig: ConnectionConfig = {
    mode: 'live',
    scriptUrl,
    secret,
    defaultPerson: 'gh',
  };
  return fetchGasGet<PingResult>(tempConfig, { action: 'ping' });
}

export async function fetchSheetState(config: ConnectionConfig, person: Person): Promise<SheetState> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return getDemoState(person);
  }
  const res = await fetchGasGet<{ ok: boolean; state: SheetState }>(config, {
    action: 'getState',
    person,
  });
  return res.state;
}

export async function logSpending(
  config: ConnectionConfig,
  payload: LogSpendingPayload
): Promise<LogResult> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return demoLogSpending(payload);
  }
  return fetchGasPost<LogResult>(config, {
    action: 'logSpending',
    ...payload,
  });
}

export async function updateEntry(
  config: ConnectionConfig,
  payload: UpdateEntryPayload
): Promise<SheetState> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return demoUpdateEntry(payload);
  }
  const res = await fetchGasPost<{ ok: boolean; state: SheetState }>(config, {
    action: 'updateEntry',
    ...payload,
  });
  return res.state;
}

export async function deleteLastEntry(
  config: ConnectionConfig,
  person: Person,
  row: number
): Promise<SheetState> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return demoDeleteLastEntry(person, row);
  }
  const res = await fetchGasPost<{ ok: boolean; state: SheetState }>(config, {
    action: 'deleteLastEntry',
    person,
    row,
  });
  return res.state;
}

export async function updateOverall(
  config: ConnectionConfig,
  payload: UpdateOverallPayload
): Promise<SheetState> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return demoUpdateOverall(payload);
  }
  const res = await fetchGasPost<{ ok: boolean; state: SheetState }>(config, {
    action: 'updateOverall',
    ...payload,
  });
  return res.state;
}

export async function sortCurrentCycle(
  config: ConnectionConfig,
  person: Person
): Promise<{ changed: boolean; state: SheetState }> {
  if (config.mode !== 'live' || !config.scriptUrl.trim()) {
    return demoSortCurrentCycle(person);
  }
  const res = await fetchGasPost<{ ok: boolean; changed: boolean; state: SheetState }>(config, {
    action: 'sortCycle',
    person,
  });
  return { changed: Boolean(res.changed), state: res.state };
}
