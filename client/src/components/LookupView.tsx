import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatCurrency } from '@shared/purist';
import {
  LANGUAGE_LABELS,
  type CatalogEntry,
  type ItemComponent,
  type ItemStatus,
  type LanguageCode,
  type LookupResult,
  type Platform,
  type PreservationRelease,
} from '@shared/types';
import { CoverArt } from './CoverArt';
import { buildComponentsFromPlatform, type ItemDraft } from './ItemModal';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Database,
  Disc,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

const EXAMPLE_IDS = [
  { code: 'SLES-03936', label: 'Digimon World 2003 (Multi-5)' },
  { code: 'SLES-01506', label: 'MGS1 France (Single FR!)' },
  { code: 'SLES-01370', label: 'MGS1 PAL (2 Discs)' },
  { code: 'SCES-00867', label: 'Final Fantasy VII (3 Discs)' },
  { code: 'SNSP-ZL-UKV', label: 'Zelda ALttP (SNES UKV)' },
  { code: 'DOL-P-GZLP-EUR', label: 'Wind Waker (GC Multi-5)' },
];

interface LookupViewProps {
  platforms: Platform[];
  defaultPuristLanguage: LanguageCode;
  currency: string;
  onStartDraft: (draft: ItemDraft) => void;
}

export function LookupView({
  platforms,
  defaultPuristLanguage,
  currency,
  onStartDraft,
}: LookupViewProps) {
  const [query, setQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState('');
  const [targetLang, setTargetLang] = useState<LanguageCode>(defaultPuristLanguage || 'EN');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncedCount, setSyncedCount] = useState<number | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const [error, setError] = useState('');
  const [cachingCover, setCachingCover] = useState(false);

  useEffect(() => {
    api
      .getPreservationStatus()
      .then((res) => setSyncedCount(res.totalEntries))
      .catch(() => {});
  }, []);

  async function runSearch(q: string, overrideLang?: LanguageCode) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.lookup(
        trimmed,
        platformFilter || undefined,
        overrideLang || targetLang
      );
      setResult(data);
      setSyncedCount(data.preservationSyncedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup mislukt.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickSyncPrimary() {
    setSyncing(true);
    setError('');
    setSyncMessage('Redump & No-Intro databases worden gedownload voor PlayStation en Nintendo Home...');
    try {
      const res = await api.syncPreservation({ preset: 'primary' });
      setSyncedCount(res.totalEntries);
      setSyncMessage(
        `Klaar! ${res.totalEntries.toLocaleString('nl-BE')} officiële Redump/No-Intro releases lokaal geïndexeerd.`
      );
      if (query.trim()) {
        await runSearch(query);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync mislukt.');
      setSyncMessage('');
    } finally {
      setSyncing(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runSearch(query);
  }

  async function prepareCover(url?: string): Promise<string> {
    if (!url) return '';
    if (url.startsWith('/api/covers/')) return url;
    try {
      setCachingCover(true);
      const cached = await api.fetchRemoteCover(url);
      return cached.coverUrl;
    } catch {
      return url;
    } finally {
      setCachingCover(false);
    }
  }

  async function openFromPreservationRelease(rel: PreservationRelease, status: ItemStatus) {
    const plat = platforms.find((p) => p.id === rel.platformId);
    const coverUrl = await prepareCover(result?.onlineCandidates[0]?.coverUrl);

    const discLang: LanguageCode =
      rel.languages.length >= 2 ? 'MULTI' : rel.languages[0] || 'EN';
    const boxLang: LanguageCode =
      rel.regionLabel.toLowerCase() === 'france'
        ? 'FR'
        : rel.regionLabel.toLowerCase() === 'germany'
        ? 'DE'
        : rel.regionLabel.toLowerCase() === 'netherlands'
        ? 'NL'
        : rel.regionLabel.toLowerCase() === 'spain'
        ? 'ES'
        : rel.regionLabel.toLowerCase() === 'italy'
        ? 'IT'
        : rel.regionLabel.toLowerCase() === 'japan'
        ? 'JP'
        : 'EN';

    // Build disc components accurately based on totalDiscs (e.g. Disc 1, Disc 2, Disc 3)
    const baseComps = buildComponentsFromPlatform(plat, boxLang, status);
    const finalComps: ItemComponent[] = [];

    if (rel.totalDiscs > 1) {
      for (let d = 1; d <= rel.totalDiscs; d++) {
        const sibling = rel.siblingDiscs.find((s) => s.discNumber === d);
        finalComps.push({
          name: `Disc ${d}${sibling?.serial ? ` (${sibling.serial})` : ''}`,
          category: 'media',
          requiredForCib: true,
          status: status === 'wishlist' ? 'missing' : 'present',
          language: discLang,
          languagesIncluded: rel.languages,
          condition: status === 'wishlist' ? null : 'good',
          notes: '',
          sortOrder: d - 1,
        });
      }
      baseComps
        .filter((c) => c.category !== 'media')
        .forEach((c) => finalComps.push({ ...c, sortOrder: finalComps.length }));
    } else {
      baseComps.forEach((c) => {
        if (c.category === 'media') {
          finalComps.push({
            ...c,
            language: discLang,
            languagesIncluded: rel.languages,
          });
        } else {
          finalComps.push(c);
        }
      });
    }

    // Add bonus disc slot (default missing so user can tick if present) when detected
    for (const bonus of rel.relatedBonusOrDemo.filter((b) => b.kind === 'bonus').slice(0, 1)) {
      finalComps.push({
        name: `Bonus Disc (${bonus.serial || 'Extra'})`,
        category: 'insert',
        requiredForCib: false,
        status: 'missing',
        language: discLang,
        languagesIncluded: rel.languages,
        condition: null,
        notes: bonus.fullName,
        sortOrder: finalComps.length,
      });
    }

    onStartDraft({
      status,
      title: rel.cleanTitle,
      platformId: rel.platformId,
      productId: rel.serial,
      region: rel.region !== 'Unknown' ? rel.region : 'PAL',
      edition: 'Black Label / Standard',
      coverUrl,
      pricePaid: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseSource: '',
      targetMaxPrice: '',
      estimatedValue: '',
      estimatedLoose: '',
      estimatedCib: '',
      estimatedNew: '',
      puristEnabled: true,
      puristTargetLanguage: targetLang,
      puristRequireCib: true,
      puristTargetEdition: '',
      wishlistPriority: 2,
      notes: `${rel.source}: ${rel.fullName} · ${rel.languageSummary}`,
      tagsText: '',
      components: finalComps,
    });
  }

  async function openFromCatalogEntry(entry: CatalogEntry, status: ItemStatus) {
    const coverUrl = await prepareCover(entry.coverUrl);
    const plat = platforms.find((p) => p.id === entry.platformId);
    const comps =
      entry.expectedComponents.length > 0
        ? entry.expectedComponents.map((tpl, idx) => ({
            name: tpl.name,
            category: tpl.category,
            requiredForCib: tpl.requiredForCib,
            status:
              status === 'wishlist' || !tpl.requiredForCib
                ? ('missing' as const)
                : ('present' as const),
            language:
              tpl.category === 'media'
                ? entry.discLanguages.length > 1
                  ? ('MULTI' as LanguageCode)
                  : entry.discLanguages[0] || 'EN'
                : tpl.category === 'manual'
                ? entry.manualLanguage
                : tpl.languageRelevant
                ? entry.boxLanguage
                : ('NONE' as LanguageCode),
            languagesIncluded: tpl.category === 'media' ? entry.discLanguages : [],
            condition: status === 'wishlist' || !tpl.requiredForCib ? null : ('good' as const),
            notes: '',
            sortOrder: idx,
          }))
        : buildComponentsFromPlatform(plat, entry.boxLanguage, status);

    onStartDraft({
      status,
      title: entry.title,
      platformId: entry.platformId,
      productId: entry.productId,
      region: entry.region,
      edition: 'Black Label / Standard',
      coverUrl,
      pricePaid: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseSource: '',
      targetMaxPrice: '',
      estimatedValue: '',
      estimatedLoose: entry.estimatedLooseEur !== null ? String(entry.estimatedLooseEur) : '',
      estimatedCib: entry.estimatedCibEur !== null ? String(entry.estimatedCibEur) : '',
      estimatedNew: entry.estimatedNewEur !== null ? String(entry.estimatedNewEur) : '',
      puristEnabled: true,
      puristTargetLanguage: targetLang,
      puristRequireCib: true,
      puristTargetEdition: '',
      wishlistPriority: 2,
      notes: entry.notes,
      tagsText: entry.genre ? entry.genre.toLowerCase() : '',
      components: comps,
    });
  }

  async function openFromOnlineCandidate(
    candidate: LookupResult['onlineCandidates'][number],
    status: ItemStatus
  ) {
    const coverUrl = await prepareCover(candidate.coverUrl);
    const pid = candidate.platformId || result?.parsed.platformId || platforms[0]?.id || 'ps1';
    const plat = platforms.find((p) => p.id === pid);
    const boxLang = result?.parsed.probableBoxLanguage || targetLang;
    onStartDraft({
      status,
      title: candidate.title,
      platformId: pid,
      productId: result?.parsed.recognized ? result.parsed.normalizedId : '',
      region:
        result?.parsed.region && result.parsed.region !== 'Unknown' ? result.parsed.region : 'PAL',
      edition: 'Standard',
      coverUrl,
      pricePaid: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseSource: '',
      targetMaxPrice: '',
      estimatedValue: '',
      estimatedLoose: '',
      estimatedCib: '',
      estimatedNew: '',
      puristEnabled: true,
      puristTargetLanguage: targetLang,
      puristRequireCib: true,
      puristTargetEdition: '',
      wishlistPriority: 2,
      notes: candidate.description || '',
      tagsText: '',
      components: buildComponentsFromPlatform(plat, boxLang, status),
    });
  }

  function openFromParsedSerial(status: ItemStatus) {
    if (!result) return;
    const pid = result.parsed.platformId || platformFilter || platforms[0]?.id || 'ps1';
    const plat = platforms.find((p) => p.id === pid);
    const comps = buildComponentsFromPlatform(plat, result.parsed.probableBoxLanguage, status).map(
      (c) =>
        c.category === 'media' && result.parsed.probableDiscLanguages.length > 1
          ? {
              ...c,
              language: 'MULTI' as LanguageCode,
              languagesIncluded: result.parsed.probableDiscLanguages,
            }
          : c
    );
    onStartDraft({
      status,
      title: result.parsed.recognized ? '' : result.query,
      platformId: pid,
      productId: result.parsed.recognized ? result.parsed.normalizedId : '',
      region: result.parsed.region !== 'Unknown' ? result.parsed.region : 'PAL',
      edition: 'Standard',
      coverUrl: result.onlineCandidates[0]?.coverUrl || '',
      pricePaid: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseSource: '',
      targetMaxPrice: '',
      estimatedValue: '',
      estimatedLoose: '',
      estimatedCib: '',
      estimatedNew: '',
      puristEnabled: true,
      puristTargetLanguage: targetLang,
      puristRequireCib: true,
      puristTargetEdition: '',
      wishlistPriority: 2,
      notes: result.parsed.notes.join(' '),
      tagsText: '',
      components: comps,
    });
  }

  const parsedPlat = result?.parsed.platformId
    ? platforms.find((p) => p.id === result.parsed.platformId)
    : undefined;

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pre-Buy Check & Product ID Lookup</h1>
          <p className="page-subtitle">
            Check vóór aankoop of een disc/cartridge écht <strong>Multi-5 / Multi-3 / Single-lang</strong> is,
            hoeveel discs erbij horen, en welke extra&apos;s of cover art bekend zijn.
          </p>
        </div>
        <div className="header-actions">
          {syncedCount !== null && syncedCount > 0 ? (
            <span className="badge badge-ok" style={{ padding: '6px 11px', fontSize: 12 }}>
              <Database size={13} /> {syncedCount.toLocaleString('nl-BE')} Redump/No-Intro releases lokaal
            </span>
          ) : (
            <button
              id="quick-sync-preservation-btn"
              type="button"
              className="btn btn-primary"
              disabled={syncing}
              onClick={handleQuickSyncPrimary}
            >
              <RefreshCw size={14} />{' '}
              {syncing ? 'Databases syncen...' : 'Sync Redump & No-Intro (PS + Nintendo)'}
            </button>
          )}
        </div>
      </div>

      {syncedCount === 0 && !syncing && (
        <div className="alert alert-info" style={{ marginBottom: 16, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <strong>Tip voor Pre-Buy taalchecks:</strong> Synchroniseer eenmalig de gratis Redump &amp; No-Intro databases (PlayStation 1–3, PSP, NES, SNES, N64, GameCube, Wii, Switch) om voor tienduizenden Product IDs exact te zien of de disc Multi-5, Multi-3 of Single-lang is.
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleQuickSyncPrimary}>
            <RefreshCw size={13} /> Nu synchroniseren
          </button>
        </div>
      )}

      {syncMessage && <div className="alert alert-ok" style={{ marginBottom: 16 }}>{syncMessage}</div>}

      <div className="panel" style={{ marginBottom: 20 }}>
        <form onSubmit={handleSubmit} className="toolbar" style={{ marginBottom: 12 }}>
          <div className="search-wrap">
            <Search size={16} />
            <input
              id="lookup-query-input"
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Typ Product ID (SLES-03936, SLES-01506, DOL-P-GZLP-EUR...) of speltitel..."
            />
          </div>
          <select
            className="select"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
          >
            <option value="">Alle platforms</option>
            {platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={targetLang}
            onChange={(e) => {
              const nextLang = e.target.value as LanguageCode;
              setTargetLang(nextLang);
              if (query.trim()) runSearch(query, nextLang);
            }}
            title="Gewenste speel-/purist-taal voor Pre-Buy Check"
          >
            {(['EN', 'NL', 'FR', 'DE', 'ES', 'IT', 'JP'] as LanguageCode[]).map((l) => (
              <option key={l} value={l}>
                Check taal: {l}
              </option>
            ))}
          </select>
          <button id="lookup-submit-btn" type="submit" className="btn btn-primary" disabled={loading}>
            <Search size={15} /> {loading ? 'Zoeken...' : 'Check'}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Probeer:</span>
          {EXAMPLE_IDS.map((ex) => (
            <button
              key={ex.code}
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setQuery(ex.code);
                runSearch(ex.code);
              }}
            >
              <span className="mono">{ex.code}</span>
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{ex.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Pre-Buy Verdict Banner */}
          {result.preBuyVerdict && (
            <div
              className={`panel`}
              style={{
                borderLeft: `5px solid ${
                  result.preBuyVerdict.status === 'safe'
                    ? 'var(--ok)'
                    : result.preBuyVerdict.status === 'warning'
                    ? 'var(--danger)'
                    : 'var(--warn)'
                }`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {result.preBuyVerdict.status === 'safe' ? (
                    <ShieldCheck size={24} style={{ color: 'var(--ok)', flexShrink: 0 }} />
                  ) : result.preBuyVerdict.status === 'warning' ? (
                    <ShieldAlert size={24} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={24} style={{ color: 'var(--warn)', flexShrink: 0 }} />
                  )}
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
                      Pre-Buy Check ({result.preBuyVerdict.sourceLabel})
                    </div>
                    <h2 style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800 }}>
                      {result.preBuyVerdict.headline}
                    </h2>
                  </div>
                </div>
                <div className="badge-row">
                  <span
                    className={`badge ${
                      result.preBuyVerdict.status === 'safe'
                        ? 'badge-ok'
                        : result.preBuyVerdict.status === 'warning'
                        ? 'badge-danger'
                        : 'badge-warn'
                    }`}
                    style={{ fontSize: 12.5, padding: '4px 10px' }}
                  >
                    {result.preBuyVerdict.languageBadge}
                  </span>
                  <span className="badge badge-info" style={{ fontSize: 12.5, padding: '4px 10px' }}>
                    <Disc size={12} /> {result.preBuyVerdict.discCount} disc
                    {result.preBuyVerdict.discCount > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                {result.preBuyVerdict.detail}
              </p>

              {result.preBuyVerdict.bonusOrDemoNotes.length > 0 && (
                <div className="alert alert-warn" style={{ flexDirection: 'column', gap: 4 }}>
                  <strong>Let op doos-inhoud / extra discs:</strong>
                  <ul style={{ margin: '2px 0 0 18px', padding: 0, fontSize: 12.5 }}>
                    {result.preBuyVerdict.bonusOrDemoNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Preservation Database Matches (Redump / No-Intro) */}
          {result.preservationMatches.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Disc size={17} style={{ color: 'var(--accent)' }} />
                  <h2 className="panel-title">
                    Redump / No-Intro Releases ({result.preservationMatches.length})
                  </h2>
                </div>
                <span className="field-hint">
                  Vergelijk regionale serials om te zien welke versie jouw gewenste taal bevat.
                </span>
              </div>

              <div className="purist-list">
                {result.preservationMatches.map((rel) => {
                  const plat = platforms.find((p) => p.id === rel.platformId);
                  const hasTarget = rel.languages.includes(targetLang);
                  return (
                    <div key={rel.id} className="issue-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, padding: '12px 14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                            {rel.cleanTitle}{' '}
                            {rel.regionLabel && (
                              <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                                ({rel.regionLabel})
                              </span>
                            )}
                          </div>
                          <div className="badge-row" style={{ marginTop: 5 }}>
                            <span className="badge badge-neutral">{rel.source}</span>
                            <span className="badge badge-neutral">{plat?.shortName || rel.platformId}</span>
                            {rel.serial && <span className="badge badge-neutral mono">{rel.serial}</span>}
                            <span
                              className={`badge ${
                                hasTarget
                                  ? 'badge-ok'
                                  : rel.languages.length > 0
                                  ? 'badge-danger'
                                  : 'badge-warn'
                              }`}
                            >
                              {rel.languageSummary}
                            </span>
                            <span className="badge badge-info">
                              {rel.totalDiscs} disc{rel.totalDiscs > 1 ? 's' : ''}
                            </span>
                            {rel.isDemo && <span className="badge badge-accent">Demo Disc</span>}
                            {rel.isBonus && <span className="badge badge-accent">Bonus Disc</span>}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={cachingCover}
                            onClick={() => openFromPreservationRelease(rel, 'owned')}
                          >
                            <Plus size={13} /> Collectie
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={cachingCover}
                            onClick={() => openFromPreservationRelease(rel, 'wishlist')}
                          >
                            <BookmarkPlus size={13} /> Wishlist
                          </button>
                        </div>
                      </div>

                      {rel.siblingDiscs.length > 1 && (
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          <strong>Alle discs in deze set:</strong>{' '}
                          {rel.siblingDiscs
                            .map((s) => `Disc ${s.discNumber}: ${s.serial || '?'}`)
                            .join(' · ')}
                        </div>
                      )}

                      {rel.relatedBonusOrDemo.length > 0 && (
                        <div style={{ fontSize: 12, color: 'var(--warn)' }}>
                          <strong>Bekende Demo/Bonus-discs bij deze titel:</strong>{' '}
                          {rel.relatedBonusOrDemo
                            .map((b) => `${b.fullName}${b.serial ? ` [${b.serial}]` : ''}`)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Serial Decoder Card */}
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={17} style={{ color: 'var(--accent)' }} />
                <h2 className="panel-title">Serial Analyse & Verificatie-links</h2>
                {result.parsed.recognized ? (
                  <span className="badge badge-ok">Herkend</span>
                ) : (
                  <span className="badge badge-neutral">Titelzoekopdracht</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => openFromParsedSerial('owned')}
                >
                  <Plus size={13} /> Nieuwe game met deze analyse
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => openFromParsedSerial('wishlist')}
                >
                  <BookmarkPlus size={13} /> Op Wishlist
                </button>
              </div>
            </div>

            {result.parsed.recognized ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 12 }}>
                <div className="metric-card" style={{ padding: '10px 12px' }}>
                  <div className="metric-label">Product ID</div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {result.parsed.normalizedId}
                  </div>
                </div>
                <div className="metric-card" style={{ padding: '10px 12px' }}>
                  <div className="metric-label">Platform</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {result.parsed.platformGuessName || 'Onbekend'}
                  </div>
                </div>
                <div className="metric-card" style={{ padding: '10px 12px' }}>
                  <div className="metric-label">Regio & Land</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {result.parsed.region}
                    {result.parsed.countryCode ? ` (${result.parsed.countryCode})` : ''}
                  </div>
                </div>
                <div className="metric-card" style={{ padding: '10px 12px' }}>
                  <div className="metric-label">Cover / Doos-taal</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {LANGUAGE_LABELS[result.parsed.probableBoxLanguage]}
                  </div>
                </div>
              </div>
            ) : null}

            {result.parsed.notes.length > 0 && (
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 10 }}>
                {result.parsed.notes.map((n, i) => (
                  <p key={i} style={{ margin: '3px 0' }}>
                    • {n}
                  </p>
                ))}
              </div>
            )}

            {parsedPlat && (
              <div style={{ marginTop: 8 }}>
                <div className="field-label" style={{ marginBottom: 6 }}>
                  Standaard CIB-componenten voor {parsedPlat.name}:
                </div>
                <div className="badge-row">
                  {parsedPlat.defaultComponents.map((c, idx) => (
                    <span
                      key={idx}
                      className={`badge ${c.requiredForCib ? 'badge-info' : 'badge-neutral'}`}
                    >
                      {c.name} {c.requiredForCib ? '· CIB' : '· optioneel'}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              {result.externalLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`btn btn-sm ${link.kind === 'box' || link.kind === 'database' ? '' : ''}`}
                >
                  {link.label} <ExternalLink size={12} />
                </a>
              ))}
            </div>
          </div>

          {/* Local Catalog Matches */}
          {result.catalogMatches.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Database size={17} style={{ color: 'var(--ok)' }} />
                  <h2 className="panel-title">
                    Eigen & Vooringeladen Catalogus ({result.catalogMatches.length})
                  </h2>
                </div>
              </div>

              <div className="purist-list">
                {result.catalogMatches.map((entry) => {
                  const plat = platforms.find((p) => p.id === entry.platformId);
                  return (
                    <div key={entry.id} className="purist-card">
                      <div className="purist-thumb">
                        <CoverArt
                          coverUrl={entry.coverUrl}
                          title={entry.title}
                          platformShortName={plat?.shortName || entry.platformId}
                          family={plat?.family}
                          productId={entry.productId}
                          compact
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                              {entry.title}
                            </h3>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                              <span className="badge badge-neutral mono">{entry.productId}</span>
                              <span className="badge badge-neutral">{plat?.shortName || entry.platformId}</span>
                              <span className="badge badge-info">{entry.region}</span>
                              {entry.releaseYear && (
                                <span className="badge badge-neutral">{entry.releaseYear}</span>
                              )}
                              <span className="badge badge-accent">
                                Disc: {entry.discLanguages.join('/')}
                              </span>
                              <span className="badge badge-warn">
                                Cover: {entry.boxLanguage} · Handleiding: {entry.manualLanguage}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={cachingCover}
                              onClick={() => openFromCatalogEntry(entry, 'owned')}
                            >
                              <Plus size={13} /> Toevoegen aan Collectie
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={cachingCover}
                              onClick={() => openFromCatalogEntry(entry, 'wishlist')}
                            >
                              <BookmarkPlus size={13} /> Wishlist
                            </button>
                          </div>
                        </div>

                        {entry.notes && (
                          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                            {entry.notes}
                          </p>
                        )}

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12.5 }}>
                          <span>
                            Loose:{' '}
                            <strong className="mono">
                              {formatCurrency(entry.estimatedLooseEur, currency)}
                            </strong>
                          </span>
                          <span>
                            CIB:{' '}
                            <strong className="mono">
                              {formatCurrency(entry.estimatedCibEur, currency)}
                            </strong>
                          </span>
                          <span>
                            Nieuw:{' '}
                            <strong className="mono">
                              {formatCurrency(entry.estimatedNewEur, currency)}
                            </strong>
                          </span>
                        </div>

                        {entry.expectedComponents.length > 0 && (
                          <div className="badge-row">
                            {entry.expectedComponents.map((c, idx) => (
                              <span
                                key={idx}
                                className={`badge ${c.requiredForCib ? 'badge-ok' : 'badge-neutral'}`}
                              >
                                <CheckCircle2 size={11} /> {c.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Online Cover / Metadata Candidates */}
          {result.onlineCandidates.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Online Cover Art & Metadata</h2>
                <span className="field-hint">
                  Cover art wordt bij het toevoegen automatisch lokaal gecachet op je server.
                </span>
              </div>
              <div className="shelf-grid">
                {result.onlineCandidates.map((cand, idx) => (
                  <div key={idx} className="game-card" style={{ cursor: 'default' }}>
                    <div className="game-card-cover">
                      <CoverArt
                        coverUrl={cand.coverUrl}
                        title={cand.title}
                        platformShortName={cand.source}
                      />
                      <span className="game-card-platform-tag">{cand.source}</span>
                    </div>
                    <div className="game-card-body">
                      <h3 className="game-card-title">{cand.title}</h3>
                      {cand.releaseYear && (
                        <div className="game-card-meta">
                          <span>Uitgebracht: {cand.releaseYear}</span>
                        </div>
                      )}
                      {cand.description && (
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
                          {cand.description.slice(0, 110)}
                          {cand.description.length > 110 ? '…' : ''}
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          style={{ flex: 1 }}
                          disabled={cachingCover}
                          onClick={() => openFromOnlineCandidate(cand, 'owned')}
                        >
                          <Plus size={13} /> Collectie
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={cachingCover}
                          onClick={() => openFromOnlineCandidate(cand, 'wishlist')}
                        >
                          Wishlist
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
