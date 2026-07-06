import * as fs from 'fs';
import * as path from 'path';
import type { NetworkProfile } from './types';

const DATA_PATH = path.join(process.cwd(), 'data', 'network-profiles.json');

const DEFAULT_PROFILES: NetworkProfile[] = [
  {
    id: 'direct',
    name: 'Direct Connection',
    mode: 'direct',
    enabled: true,
  },
];

let profiles: NetworkProfile[] = [...DEFAULT_PROFILES];

function loadProfiles(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(DATA_PATH)) {
      const raw = fs.readFileSync(DATA_PATH, 'utf8');
      const parsed = JSON.parse(raw) as NetworkProfile[];
      if (Array.isArray(parsed)) {
        // Ensure 'direct' profile always exists
        const hasDirect = parsed.some(p => p.id === 'direct');
        profiles = hasDirect ? parsed : [...DEFAULT_PROFILES, ...parsed];
      }
    }
  } catch (err) {
    console.warn('[NetworkProfiles] Failed to load from disk:', err);
  }
}

function saveProfiles(): void {
  try {
    const dir = path.dirname(DATA_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DATA_PATH, JSON.stringify(profiles, null, 2), 'utf8');
  } catch (err) {
    console.warn('[NetworkProfiles] Failed to save to disk:', err);
  }
}

loadProfiles();

export function getNetworkProfiles(): NetworkProfile[] {
  return [...profiles];
}

export function getNetworkProfile(id: string): NetworkProfile | undefined {
  return profiles.find(p => p.id === id);
}

export function upsertNetworkProfile(profile: NetworkProfile): NetworkProfile {
  const idx = profiles.findIndex(p => p.id === profile.id);
  if (idx >= 0) profiles[idx] = profile;
  else profiles.push(profile);
  saveProfiles();
  return profile;
}

export function deleteNetworkProfile(id: string): boolean {
  const idx = profiles.findIndex(p => p.id === id);
  if (idx < 0) return false;
  profiles.splice(idx, 1);
  saveProfiles();
  return true;
}

export async function verifyDirectIp(verifyUrl?: string): Promise<{ ip: string; source: string }> {
  const url = verifyUrl || 'https://api.ipify.org?format=json';
  try {
    const resp = await fetch(url);
    const data = await resp.json() as any;
    return { ip: data.ip || 'unknown', source: 'direct' };
  } catch {
    return { ip: 'unknown', source: 'direct-error' };
  }
}
