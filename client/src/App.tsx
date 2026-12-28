import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type CollectionStats } from './api';
import { formatCurrency } from '@shared/purist';
import {
  LANGUAGE_SHORT,
  type CollectionItem,
  type Platform,
  type UserProfile,
} from '@shared/types';
import { AuthScreen } from './components/AuthScreen';
import { CoverArt } from './components/CoverArt';
import {
  buildComponentsFromPlatform,
  createDraftFromItem,
  ItemModal,
  type ItemDraft,
} from './components/ItemModal';
import { LookupView } from './components/LookupView';
import { PuristView } from './components/PuristView';
import { WishlistView } from './components/WishlistView';
import { SettingsView } from './components/SettingsView';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Database,
  LayoutGrid,
  Library,
  LogOut,
  Moon,
  Plus,
  ScanBarcode,
  Search,
  Settings,
  Sparkles,
  Sun,
  Table2,
} from 'lucide-react';

type ActiveTab = 'collection' | 'purist' | 'wishlist' | 'lookup' | 'settings';

export function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('collectohub_theme') as 'light' | 'dark') || 'light';
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('collection');
  const [openScannerOnLookup, setOpenScannerOnLookup] = useState(false);
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [stats, setStats] = useState<CollectionStats | null>(null);

  // Collection filters
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'value' | 'paid' | 'platform'>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [editingDraft, setEditingDraft] = useState<ItemDraft | null>(null);

  const initialInviteToken = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('invite') || '';
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('collectohub_theme', theme);
  }, [theme]);

  const loadAppData = useCallback(async () => {
    const [platRes, itemsRes, statsRes] = await Promise.all([
      api.getPlatforms(),
      api.getItems(),
      api.getStats(),
    ]);
    setPlatforms(platRes.platforms);
    setItems(itemsRes.items);
    setStats(statsRes);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const status = await api.getAuthStatus();
        setNeedsSetup(status.needsSetup);
        setUser(status.user);
        if (status.user) {
          await loadAppData();
        }
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [loadAppData]);

  const platformMap = useMemo(
    () => new Map(platforms.map((p) => [p.id, p])),
    [platforms]
  );

  const ownedItems = useMemo(
    () => items.filter((i) => i.status === 'owned'),
    [items]
  );

  const getCopyGroupKey = useCallback((item: { platformId: string; productId: string; title: string }) => {
    const baseSerial = item.productId
      .trim()
      .toUpperCase()
      .replace(/-(FR|DE|EN|NL|ES|IT|UK|0|1)$/, '');
    if (baseSerial) return `serial:${item.platformId}:${baseSerial}`;
    const cleanTitle = item.title
      .replace(/\s*\([^)]*\)/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    return `title:${item.platformId}:${cleanTitle}`;
  }, []);

  const copyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of ownedItems) {
      const k = getCopyGroupKey(item);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return counts;
  }, [ownedItems, getCopyGroupKey]);

  const filteredOwned = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ownedItems
      .filter((item) => {
        if (platformFilter && item.platformId !== platformFilter) return false;
        if (q) {
          const hay = `${item.title} ${item.productId} ${item.barcode || ''} ${item.copyLabel || ''} ${item.notes} ${item.tags.join(' ')} ${item.edition}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        switch (statusFilter) {
          case 'sealed':
            return item.isSealed || item.evaluation.completeness === 'Sealed';
          case 'cib':
            return item.evaluation.completeness === 'CIB';
          case 'incomplete':
            return item.evaluation.completeness === 'Incompleet';
          case 'loose':
            return item.evaluation.completeness === 'Loose';
          case 'duplicates':
            return (copyGroupCounts.get(getCopyGroupKey(item)) || 0) >= 2;
          case 'purist_ok':
            return item.puristEnabled && item.evaluation.puristSatisfied;
          case 'purist_upgrade':
            return item.puristEnabled && !item.evaluation.puristSatisfied;
          case 'repro':
            return item.evaluation.hasRepro;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'title':
            return a.title.localeCompare(b.title);
          case 'value':
            return (b.evaluation.effectiveEstimatedValue ?? -1) - (a.evaluation.effectiveEstimatedValue ?? -1);
          case 'paid':
            return (b.pricePaid ?? -1) - (a.pricePaid ?? -1);
          case 'platform':
            return a.platformId.localeCompare(b.platformId) || a.title.localeCompare(b.title);
          default:
            return b.updatedAt.localeCompare(a.updatedAt);
        }
      });
  }, [ownedItems, platformFilter, searchQuery, statusFilter, sortBy, copyGroupCounts, getCopyGroupKey]);

  function openNewItemModal(status: 'owned' | 'wishlist') {
    const defaultPlat = platforms.find((p) => p.id === (platformFilter || 'ps1')) || platforms[0];
    const defaultLang = user?.defaultPuristLanguage || 'EN';
    setEditingDraft({
      status,
      title: '',
      platformId: defaultPlat?.id || 'ps1',
      productId: '',
      barcode: '',
      region: 'PAL',
      edition: 'Black Label / Standard',
      copyLabel: '',
      isSealed: false,
      coverUrl: '',
      pricePaid: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseSource: '',
      targetMaxPrice: '',
      estimatedValue: '',
      estimatedLoose: '',
      estimatedCib: '',
      estimatedNew: '',
      puristEnabled: true,
      puristTargetLanguage: defaultLang,
      puristRequireCib: true,
      puristTargetEdition: '',
      wishlistPriority: 2,
      notes: '',
      tagsText: '',
      components: buildComponentsFromPlatform(defaultPlat, defaultLang, status),
    });
  }

  function openQuickBarcodeScan() {
    setActiveTab('lookup');
    setOpenScannerOnLookup(true);
  }

  async function handleLogout() {
    await api.logout();
    setUser(null);
    setItems([]);
    setStats(null);
  }

  if (authLoading) {
    return (
      <div className="auth-page">
        <div className="panel">CollectoHub laden...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        initialInviteToken={initialInviteToken}
        onAuthenticated={async (loggedInUser) => {
          setUser(loggedInUser);
          setNeedsSetup(false);
          if (initialInviteToken) {
            window.history.replaceState({}, '', '/');
          }
          await loadAppData();
        }}
      />
    );
  }

  const currency = user.defaultCurrency || 'EUR';
  const wishlistCount = stats?.wishlistCount ?? items.filter((i) => i.status === 'wishlist').length;
  const upgradeCount = stats?.puristUpgradeNeededCount ?? 0;

  return (
    <div className="app-shell">
      {/* Smartphone Top Header (visible on <= 820px) */}
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <div className="brand-mark" style={{ width: 30, height: 30, fontSize: 13 }}>CH</div>
          <div className="brand-title" style={{ fontSize: 15 }}>CollectoHub</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={openQuickBarcodeScan}
            aria-label="Scan Barcode"
          >
            <ScanBarcode size={15} /> Scan
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title={theme === 'light' ? 'Donker thema' : 'Licht thema'}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title="Uitloggen"
            onClick={handleLogout}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">CH</div>
          <div>
            <div className="brand-title">CollectoHub</div>
            <div className="brand-sub">Retro Game Archive</div>
          </div>
        </div>

        <nav className="nav-list" aria-label="Hoofdnavigatie">
          <button
            id="nav-collection"
            type="button"
            className={`nav-item ${activeTab === 'collection' ? 'active' : ''}`}
            onClick={() => setActiveTab('collection')}
          >
            <span className="nav-item-left">
              <Library size={16} /> Collectie
            </span>
            <span className="nav-count">{ownedItems.length}</span>
          </button>

          <button
            id="nav-purist"
            type="button"
            className={`nav-item ${activeTab === 'purist' ? 'active' : ''}`}
            onClick={() => setActiveTab('purist')}
          >
            <span className="nav-item-left">
              <Sparkles size={16} /> Purist & Upgrades
            </span>
            <span className={`nav-count ${upgradeCount > 0 ? 'warn' : ''}`}>{upgradeCount}</span>
          </button>

          <button
            id="nav-wishlist"
            type="button"
            className={`nav-item ${activeTab === 'wishlist' ? 'active' : ''}`}
            onClick={() => setActiveTab('wishlist')}
          >
            <span className="nav-item-left">
              <Bookmark size={16} /> Wishlist
            </span>
            <span className="nav-count">{wishlistCount}</span>
          </button>

          <button
            id="nav-lookup"
            type="button"
            className={`nav-item ${activeTab === 'lookup' ? 'active' : ''}`}
            onClick={() => setActiveTab('lookup')}
          >
            <span className="nav-item-left">
              <ScanBarcode size={16} /> Lookup &amp; Barcode
            </span>
          </button>

          <button
            id="nav-settings"
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span className="nav-item-left">
              <Settings size={16} /> Backup & Beheer
            </span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div>
              <div className="user-pill-name">{user.displayName}</div>
              <div className="user-pill-role">
                @{user.username} · {user.role === 'admin' ? 'Admin' : 'Collector'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title={theme === 'light' ? 'Donker thema' : 'Licht thema'}
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              >
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title="Uitloggen"
                onClick={handleLogout}
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        {activeTab === 'collection' && (
          <section>
            <div className="page-header">
              <div>
                <h1 className="page-title">Mijn Collectie</h1>
                <p className="page-subtitle">
                  Beheer je fysieke retro games tot op component-, taal- en purist-niveau.
                </p>
              </div>
              <div className="header-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setActiveTab('lookup')}
                >
                  <Database size={15} /> Product ID Opzoeken
                </button>
                <button
                  id="add-game-btn"
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openNewItemModal('owned')}
                >
                  <Plus size={15} /> Game toevoegen
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            {stats && (
              <div className="metrics-strip">
                <div className="metric-card">
                  <div className="metric-label">Games in bezit</div>
                  <div className="metric-value">{stats.ownedCount}</div>
                  <div className="metric-sub">
                    {stats.sealedCount > 0 ? `${stats.sealedCount} Sealed · ` : ''}
                    {stats.cibCount} CIB · {stats.incompleteCount} Incompleet · {stats.looseCount} Loose
                  </div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Geschatte waarde</div>
                  <div className="metric-value">{formatCurrency(stats.totalEstimated, currency)}</div>
                  <div className="metric-sub">O.b.v. huidige staat & richtprijzen</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Totaal betaald</div>
                  <div className="metric-value">{formatCurrency(stats.totalPaid, currency)}</div>
                  <div
                    className={`metric-sub ${
                      stats.totalProfitLoss >= 0 ? 'text-ok' : 'text-danger'
                    }`}
                  >
                    {stats.totalProfitLoss >= 0 ? '+' : ''}
                    {formatCurrency(stats.totalProfitLoss, currency)} t.o.v. aankoop
                  </div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Purist Score</div>
                  <div className="metric-value">
                    {stats.ownedCount > 0
                      ? `${Math.round((stats.puristSatisfiedCount / stats.ownedCount) * 100)}%`
                      : '—'}
                  </div>
                  <div className="metric-sub">
                    {stats.puristSatisfiedCount} perfect · {stats.puristUpgradeNeededCount} te upgraden
                  </div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Open Upgrade-taken</div>
                  <div className={`metric-value ${stats.totalPuristTasks > 0 ? 'text-warn' : 'text-ok'}`}>
                    {stats.totalPuristTasks}
                  </div>
                  <div className="metric-sub">Ontbrekende boekjes & taal-swaps</div>
                </div>
              </div>
            )}

            {/* Filter Toolbar */}
            <div className="toolbar">
              <div className="search-wrap">
                <Search size={15} />
                <input
                  id="collection-search"
                  className="input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Zoek op titel, Product ID, barcode, label (Sealed/Playable)..."
                />
              </div>

              <select
                className="select"
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value)}
              >
                <option value="">Alle platforms</option>
                <optgroup label="PlayStation">
                  {platforms
                    .filter((p) => p.family === 'playstation')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Nintendo Home">
                  {platforms
                    .filter((p) => p.family === 'nintendo-home')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Nintendo Handheld">
                  {platforms
                    .filter((p) => p.family === 'nintendo-handheld')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Sega / Xbox / Overige">
                  {platforms
                    .filter((p) => p.family === 'sega-xbox-other')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
              </select>

              <select
                className="select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Alle statussen</option>
                <option value="sealed">Sealed (Nieuw)</option>
                <option value="cib">Volledig CIB</option>
                <option value="incomplete">Incompleet</option>
                <option value="loose">Loose (enkel disc/cart)</option>
                <option value="duplicates">Dubbels / Meerdere exemplaren (2+)</option>
                <option value="purist_ok">Purist OK</option>
                <option value="purist_upgrade">Purist upgrade nodig</option>
                <option value="repro">Bevat repro</option>
              </select>

              <select
                className="select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              >
                <option value="updated">Recent bijgewerkt</option>
                <option value="title">Titel (A–Z)</option>
                <option value="value">Richtwaarde (hoog–laag)</option>
                <option value="paid">Betaalde prijs (hoog–laag)</option>
                <option value="platform">Platform</option>
              </select>

              <div className="segmented">
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                  title="Kaartweergave"
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'table' ? 'active' : ''}
                  onClick={() => setViewMode('table')}
                  title="Tabelweergave"
                >
                  <Table2 size={14} />
                </button>
              </div>
            </div>

            {/* Empty State or Collection Grid/Table */}
            {filteredOwned.length === 0 ? (
              <div className="empty-state">
                <Library size={34} style={{ color: 'var(--text-muted)' }} />
                <h3>
                  {ownedItems.length === 0
                    ? 'Je collectie is nog leeg'
                    : 'Geen games gevonden voor deze filter'}
                </h3>
                <p>
                  {ownedItems.length === 0
                    ? 'Voeg je eerste retro game toe of zoek een Product ID op (zoals SLES-03936) om direct alle componenten en richtprijzen in te laden.'
                    : 'Pas je zoekterm of filter aan om andere games te tonen.'}
                </p>
                {ownedItems.length === 0 && (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => openNewItemModal('owned')}
                    >
                      <Plus size={15} /> Handmatig toevoegen
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setActiveTab('lookup')}
                    >
                      <Database size={15} /> Via Product ID Lookup
                    </button>
                  </div>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div className="shelf-grid">
                {filteredOwned.map((item) => {
                  const plat = platformMap.get(item.platformId);
                  const ev = item.evaluation;
                  const copyCount = copyGroupCounts.get(getCopyGroupKey(item)) || 1;
                  return (
                    <article
                      key={item.id}
                      className="game-card"
                      onClick={() => setEditingDraft(createDraftFromItem(item))}
                    >
                      <div className="game-card-cover">
                        <CoverArt
                          coverUrl={item.coverUrl}
                          title={item.title}
                          platformShortName={plat?.shortName || item.platformId}
                          family={plat?.family}
                          productId={item.productId}
                        />
                        <span className="game-card-platform-tag">
                          {plat?.shortName || item.platformId}
                        </span>
                        <span className="game-card-region-tag">
                          {copyCount >= 2 ? `${copyCount}x · ` : ''}
                          {item.region}
                        </span>
                      </div>

                      <div className="game-card-body">
                        <h3 className="game-card-title">{item.title}</h3>
                        <div className="game-card-meta">
                          <span className="mono">{item.productId || 'Geen serial'}</span>
                          <span>{item.edition}</span>
                        </div>

                        <div className="badge-row">
                          {item.copyLabel && (
                            <span className="badge badge-info">{item.copyLabel}</span>
                          )}
                          <span
                            className={`badge ${
                              ev.completeness === 'Sealed'
                                ? 'badge-accent'
                                : ev.completeness === 'CIB'
                                ? 'badge-ok'
                                : ev.completeness === 'Loose'
                                ? 'badge-danger'
                                : 'badge-warn'
                            }`}
                          >
                            {ev.completeness === 'Sealed'
                              ? 'Sealed'
                              : `${ev.completeness} (${ev.cibProgress.present}/${ev.cibProgress.required})`}
                          </span>
                          {item.puristEnabled && (
                            <span
                              className={`badge ${
                                ev.puristSatisfied ? 'badge-ok' : 'badge-warn'
                              }`}
                            >
                              {ev.puristSatisfied ? (
                                <>
                                  <CheckCircle2 size={11} /> Purist {item.puristTargetLanguage}
                                </>
                              ) : (
                                <>
                                  <AlertTriangle size={11} /> {ev.puristIssues.length} upgrade
                                  {ev.puristIssues.length > 1 ? 's' : ''}
                                </>
                              )}
                            </span>
                          )}
                          {ev.hasRepro && <span className="badge badge-danger">Repro</span>}
                        </div>

                        {ev.puristIssues.length > 0 && (
                          <div className="game-card-issues">
                            {ev.puristIssues
                              .slice(0, 2)
                              .map((iss) => iss.summary)
                              .join(' · ')}
                            {ev.puristIssues.length > 2
                              ? ` (+${ev.puristIssues.length - 2})`
                              : ''}
                          </div>
                        )}

                        <div className="game-card-footer">
                          <div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Betaald</div>
                            <strong className="mono">
                              {formatCurrency(item.pricePaid, currency)}
                            </strong>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Richtwaarde</div>
                            <strong className="mono">
                              {formatCurrency(ev.effectiveEstimatedValue, currency)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Titel</th>
                      <th>Platform</th>
                      <th>Product ID</th>
                      <th>Staat</th>
                      <th>Talen (onderdelen)</th>
                      <th>Purist</th>
                      <th>Betaald</th>
                      <th>Richtwaarde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOwned.map((item) => {
                      const plat = platformMap.get(item.platformId);
                      const ev = item.evaluation;
                      const copyCount = copyGroupCounts.get(getCopyGroupKey(item)) || 1;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setEditingDraft(createDraftFromItem(item))}
                        >
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong>{item.title}</strong>
                              {item.copyLabel && (
                                <span className="badge badge-info">{item.copyLabel}</span>
                              )}
                              {copyCount >= 2 && (
                                <span className="badge badge-neutral mono">{copyCount}x</span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {item.region} · {item.edition}
                            </div>
                          </td>
                          <td>{plat?.shortName || item.platformId}</td>
                          <td className="mono">{item.productId || '—'}</td>
                          <td>
                            <span
                              className={`badge ${
                                ev.completeness === 'Sealed'
                                  ? 'badge-accent'
                                  : ev.completeness === 'CIB'
                                  ? 'badge-ok'
                                  : 'badge-warn'
                              }`}
                            >
                              {ev.completeness === 'Sealed'
                                ? 'Sealed'
                                : `${ev.completeness} (${ev.cibProgress.present}/${ev.cibProgress.required})`}
                            </span>
                          </td>
                          <td>
                            <div className="badge-row">
                              {item.components
                                .filter((c) => c.category !== 'case')
                                .slice(0, 4)
                                .map((c, idx) => (
                                  <span
                                    key={idx}
                                    className={`badge ${
                                      c.status === 'missing'
                                        ? 'badge-danger'
                                        : c.status === 'repro'
                                        ? 'badge-warn'
                                        : 'badge-neutral'
                                    }`}
                                  >
                                    {c.name.split(' ')[0]}:{' '}
                                    {c.status === 'missing'
                                      ? 'Mist'
                                      : LANGUAGE_SHORT[c.language] || c.language}
                                  </span>
                                ))}
                            </div>
                          </td>
                          <td>
                            {!item.puristEnabled ? (
                              <span className="badge badge-neutral">Uit</span>
                            ) : ev.puristSatisfied ? (
                              <span className="badge badge-ok">OK ({item.puristTargetLanguage})</span>
                            ) : (
                              <span className="badge badge-warn">
                                {ev.puristIssues.length} open
                              </span>
                            )}
                          </td>
                          <td className="mono">{formatCurrency(item.pricePaid, currency)}</td>
                          <td className="mono">
                            <strong>{formatCurrency(ev.effectiveEstimatedValue, currency)}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === 'purist' && (
          <PuristView
            items={items}
            platforms={platforms}
            onEditItem={(item) => setEditingDraft(createDraftFromItem(item))}
          />
        )}

        {activeTab === 'wishlist' && (
          <WishlistView
            items={items}
            platforms={platforms}
            currency={currency}
            onAddWishlist={() => openNewItemModal('wishlist')}
            onEditItem={(item) => setEditingDraft(createDraftFromItem(item))}
            onPromoted={async (promotedItem) => {
              await loadAppData();
              setEditingDraft(createDraftFromItem(promotedItem));
            }}
          />
        )}

        {activeTab === 'lookup' && (
          <LookupView
            platforms={platforms}
            ownedItems={ownedItems}
            defaultPuristLanguage={user.defaultPuristLanguage}
            currency={currency}
            onStartDraft={(draft) => setEditingDraft(draft)}
            autoOpenScanner={openScannerOnLookup}
            onScannerOpened={() => setOpenScannerOnLookup(false)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            platforms={platforms}
            onUserUpdated={(updated) => setUser(updated)}
            onDataChanged={loadAppData}
          />
        )}
      </main>

      {/* Smartphone Sticky Bottom Navigation Bar (visible on <= 820px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobiele navigatie">
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'collection' ? 'active' : ''}`}
          onClick={() => setActiveTab('collection')}
        >
          <Library size={19} />
          <span>Collectie</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'purist' ? 'active' : ''}`}
          onClick={() => setActiveTab('purist')}
        >
          <Sparkles size={19} />
          <span>Purist</span>
          {upgradeCount > 0 && <span className="mobile-nav-badge">{upgradeCount}</span>}
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'lookup' ? 'active' : ''}`}
          onClick={() => setActiveTab('lookup')}
        >
          <ScanBarcode size={20} />
          <span>Scan/Check</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'wishlist' ? 'active' : ''}`}
          onClick={() => setActiveTab('wishlist')}
        >
          <Bookmark size={19} />
          <span>Wishlist</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={19} />
          <span>Beheer</span>
        </button>
      </nav>

      {editingDraft && (
        <ItemModal
          key={editingDraft.id ?? 'new'}
          initialDraft={editingDraft}
          platforms={platforms}
          currency={currency}
          siblingCopies={
            editingDraft.id
              ? ownedItems.filter(
                  (other) =>
                    other.id !== editingDraft.id &&
                    getCopyGroupKey(other) === getCopyGroupKey(editingDraft)
                )
              : []
          }
          onClose={() => setEditingDraft(null)}
          onSaved={async (saved) => {
            setEditingDraft(null);
            await loadAppData();
            if (activeTab === 'lookup') {
              setActiveTab(saved.status === 'wishlist' ? 'wishlist' : 'collection');
            }
          }}
          onDuplicated={async (newCopy) => {
            await loadAppData();
            setEditingDraft(createDraftFromItem(newCopy));
          }}
          onSwapped={async () => {
            await loadAppData();
          }}
          onDeleted={async () => {
            setEditingDraft(null);
            await loadAppData();
          }}
        />
      )}
    </div>
  );
}
