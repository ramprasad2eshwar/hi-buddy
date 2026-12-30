import type { AppDatabase, Role } from '../types.ts';
import { createInitialSeedDatabase } from './seedData.ts';

const STORAGE_KEY = 'ssd_perf_intel_db_v1';

export type Permission =
  | 'project:read'
  | 'project:write'
  | 'project:archive'
  | 'import:write'
  | 'threshold:write'
  | 'analysis:write'
  | 'retest:write'
  | 'report:export'
  | 'user:manage'
  | 'audit:read';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: [
    'project:read',
    'project:write',
    'project:archive',
    'import:write',
    'threshold:write',
    'analysis:write',
    'retest:write',
    'report:export',
    'user:manage',
    'audit:read',
  ],
  engineer: [
    'project:read',
    'project:write',
    'import:write',
    'threshold:write',
    'analysis:write',
    'retest:write',
    'report:export',
  ],
  reviewer: ['project:read', 'analysis:write', 'retest:write', 'report:export', 'audit:read'],
  viewer: ['project:read', 'report:export'],
};

export function hasPermission(role: Role, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDatabase;
      if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean seed
  }
  const seeded = createInitialSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

export function saveDatabase(db: AppDatabase): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetDatabase(): AppDatabase {
  const seeded = createInitialSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Optional FastAPI backend connectivity probe.
 * Uses only the explicitly configured internal URL (zero external network calls).
 */
export async function probeFastApiBackend(): Promise<{
  connected: boolean;
  url: string | null;
  version?: string;
}> {
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';
  if (!base || base === '/api/v1') {
    // Only probe when running locally or explicitly configured to avoid noisy 404s on static previews
    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    if (!isLocalHost && !import.meta.env.VITE_API_BASE_URL) {
      return { connected: false, url: null };
    }
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1400);
    const res = await fetch(`${base.replace(/\/$/, '')}/health`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);
    if (!res.ok) return { connected: false, url: null };
    const data = (await res.json()) as { status?: string; version?: string };
    if (data.status === 'ok') {
      return { connected: true, url: base, version: data.version };
    }
  } catch {
    // Graceful local-mode operation
  }
  return { connected: false, url: null };
}
