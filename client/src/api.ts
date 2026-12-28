import type {
  BackupPayload,
  CatalogEntry,
  CollectionItem,
  IntegrationSettings,
  InviteRecord,
  LookupResult,
  Platform,
  PriceHistoryEntry,
  UserProfile,
} from '@shared/types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  if (!resp.ok) {
    let msg = `Fout (${resp.status})`;
    try {
      const data = (await resp.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  return (await resp.json()) as T;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  authenticated: boolean;
  user: UserProfile | null;
}

export interface CollectionStats {
  ownedCount: number;
  wishlistCount: number;
  totalPaid: number;
  totalEstimated: number;
  totalProfitLoss: number;
  sealedCount: number;
  cibCount: number;
  incompleteCount: number;
  looseCount: number;
  puristSatisfiedCount: number;
  puristUpgradeNeededCount: number;
  totalPuristTasks: number;
  wishlistTotalBudget: number;
  byPlatform: Array<{ platformId: string; shortName: string; count: number; value: number }>;
}

export const api = {
  // Auth
  getAuthStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  setupAdmin: (payload: {
    username: string;
    displayName: string;
    password: string;
    defaultPuristLanguage: string;
  }) =>
    request<{ user: UserProfile }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (username: string, password: string) =>
    request<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  registerWithInvite: (payload: {
    inviteToken: string;
    username: string;
    displayName: string;
    password: string;
  }) =>
    request<{ user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (payload: Partial<UserProfile>) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Platforms
  getPlatforms: () => request<{ platforms: Platform[] }>('/api/platforms'),
  createPlatform: (payload: Partial<Platform>) =>
    request<{ platform: Platform }>('/api/platforms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePlatform: (id: string) =>
    request<{ ok: boolean }>(`/api/platforms/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Items
  getItems: (status?: 'owned' | 'wishlist') =>
    request<{ items: CollectionItem[] }>(
      status ? `/api/items?status=${encodeURIComponent(status)}` : '/api/items'
    ),
  getItem: (id: number) =>
    request<{ item: CollectionItem; priceHistory: PriceHistoryEntry[] }>(`/api/items/${id}`),
  getStats: () => request<CollectionStats>('/api/items/stats/summary'),
  createItem: (payload: Record<string, unknown>) =>
    request<{ item: CollectionItem }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateItem: (id: number, payload: Record<string, unknown>) =>
    request<{ item: CollectionItem }>(`/api/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  duplicateItem: (id: number, payload?: Record<string, unknown>) =>
    request<{ item: CollectionItem }>(`/api/items/${id}/duplicate`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  swapComponent: (
    id: number,
    payload: { targetItemId: number; sourceComponentIndex: number; targetComponentIndex?: number }
  ) =>
    request<{ sourceItem: CollectionItem; targetItem: CollectionItem }>(
      `/api/items/${id}/swap-component`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  moveToCollection: (id: number, payload: Record<string, unknown>) =>
    request<{ item: CollectionItem }>(`/api/items/${id}/move-to-collection`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteItem: (id: number) =>
    request<{ ok: boolean }>(`/api/items/${id}`, { method: 'DELETE' }),

  // Lookup & Catalog & Covers
  lookup: (q: string, platform?: string, targetLang?: string) => {
    const params = new URLSearchParams({ q });
    if (platform) params.set('platform', platform);
    if (targetLang) params.set('targetLang', targetLang);
    return request<LookupResult>(`/api/lookup?${params.toString()}`);
  },
  getPreservationStatus: () =>
    request<{
      statuses: import('@shared/types').PreservationSyncStatus[];
      totalEntries: number;
    }>('/api/preservation/status'),
  syncPreservation: (payload: { platformIds?: string[]; preset?: 'primary' | 'all' }) =>
    request<{
      ok: boolean;
      synced: Array<{ platformId: string; source: string; entryCount: number }>;
      failed: Array<{ platformId: string; error: string }>;
      statuses: import('@shared/types').PreservationSyncStatus[];
      totalEntries: number;
    }>('/api/preservation/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  lookupPriceCharting: (q: string) =>
    request<{ looseEur: number | null; cibEur: number | null; newEur: number | null; productName?: string }>(
      `/api/lookup/pricecharting?q=${encodeURIComponent(q)}`
    ),
  getCatalog: (q = '', platformId = '') => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (platformId) params.set('platformId', platformId);
    return request<{ entries: CatalogEntry[] }>(`/api/catalog?${params.toString()}`);
  },
  saveCatalogEntry: (payload: Record<string, unknown>) =>
    request<{ entry: CatalogEntry }>('/api/catalog', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  fetchRemoteCover: (url: string) =>
    request<{ coverUrl: string }>('/api/covers/fetch', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  autoCover: (payload: { title: string; platformId: string; productId?: string }) =>
    request<{ coverUrl: string }>('/api/covers/auto', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadCover: (file: File) => {
    const form = new FormData();
    form.append('cover', file);
    return request<{ coverUrl: string }>('/api/covers/upload', {
      method: 'POST',
      body: form,
    });
  },

  // Backups & CSV
  importBackup: (backup: BackupPayload, mode: 'merge' | 'replace') =>
    request<{ ok: boolean; mode: 'merge' | 'replace'; importedCount: number; skippedCount: number }>('/api/backup/import', {
      method: 'POST',
      body: JSON.stringify({ backup, mode }),
    }),
  importPricesCsv: (csvText: string) =>
    request<{ ok: boolean; updatedItems: number; unmatchedRows: number }>(
      '/api/backup/import-prices-csv',
      {
        method: 'POST',
        body: JSON.stringify({ csvText }),
      }
    ),

  // Admin
  getAdminUsers: () =>
    request<{ users: Array<UserProfile & { ownedCount: number; wishlistCount: number }> }>(
      '/api/admin/users'
    ),
  createAdminUser: (payload: {
    username: string;
    displayName: string;
    password: string;
    role: 'admin' | 'user';
  }) =>
    request<{ user: UserProfile }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetUserPassword: (userId: number, newPassword: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  deleteAdminUser: (userId: number) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}`, { method: 'DELETE' }),
  getInvites: () => request<{ invites: InviteRecord[] }>('/api/admin/invites'),
  createInvite: (daysValid = 7) =>
    request<{ invite: InviteRecord }>('/api/admin/invites', {
      method: 'POST',
      body: JSON.stringify({ daysValid }),
    }),
  deleteInvite: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/invites/${id}`, { method: 'DELETE' }),
  getIntegrations: () => request<IntegrationSettings>('/api/admin/integrations'),
  saveIntegrations: (payload: {
    igdbClientId?: string;
    igdbClientSecret?: string;
    priceChartingToken?: string;
    theGamesDbApiKey?: string;
  }) =>
    request<IntegrationSettings>('/api/admin/integrations', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
