import * as fs from 'fs';
import * as path from 'path';
import type { ProviderWorker } from '../runtime/types';
import { getNetworkProfile } from '../runtime/networkProfiles';

const DATA_PATH = path.join(process.cwd(), 'data', 'workers.json');

let workersState: ProviderWorker[] = [];

function loadWorkers(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(DATA_PATH)) {
      const raw = fs.readFileSync(DATA_PATH, 'utf8');
      const parsed = JSON.parse(raw) as ProviderWorker[];
      if (Array.isArray(parsed)) {
        workersState = parsed;
      }
    }
  } catch (err) {
    console.warn('[Workers] Failed to load from disk:', err);
  }
}

function saveWorkers(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_PATH, JSON.stringify(workersState, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Workers] Failed to save to disk:', err);
  }
}

loadWorkers();

export function setWorkers(workers: ProviderWorker[]): void {
  workersState = workers;
  saveWorkers();
}

export function getWorkers(): ProviderWorker[] {
  return [...workersState];
}

export function upsertWorker(w: ProviderWorker): ProviderWorker {
  const idx = workersState.findIndex(x => x.id === w.id);
  if (idx >= 0) workersState[idx] = w;
  else workersState.push(w);
  saveWorkers();
  return w;
}

export function deleteWorker(id: string): boolean {
  const idx = workersState.findIndex(x => x.id === id);
  if (idx < 0) return false;
  workersState.splice(idx, 1);
  saveWorkers();
  return true;
}

export async function verifyWorkerIp(workerId: string): Promise<{ workerId: string; ip: string; expectedIp?: string; match: boolean } | null> {
  const w = workersState.find(x => x.id === workerId);
  if (!w) return null;
  try {
    const profile = getNetworkProfile(w.networkProfileId);
    const proxyUrl = profile?.proxyUrl;
    const endpoint = proxyUrl
      ? `${w.baseUrl}/api/egress/proxy-ip?proxyUrl=${encodeURIComponent(proxyUrl)}`
      : `${w.baseUrl}/api/egress/direct-ip`;
    const resp = await fetch(endpoint);
    const data = await resp.json() as any;
    const ip = data?.ip || 'unknown';
    const match = w.expectedIp ? ip === w.expectedIp : true;
    w.lastVerifiedIp = ip;
    w.lastVerifiedAt = Date.now();
    w.status = match ? 'healthy' : 'ip-mismatch';
    saveWorkers();
    return { workerId, ip, expectedIp: w.expectedIp, match };
  } catch {
    w.status = 'offline';
    saveWorkers();
    return { workerId, ip: 'unreachable', expectedIp: w.expectedIp, match: false };
  }
}
