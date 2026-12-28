import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatCurrency } from '@shared/purist';
import {
  LANGUAGE_LABELS,
  type CatalogEntry,
  type ItemStatus,
  type LanguageCode,
  type LookupResult,
  type Platform,
} from '@shared/types';
import { CoverArt } from './CoverArt';
import { buildComponentsFromPlatform, type ItemDraft } from './ItemModal';
import {
  BookmarkPlus,
  CheckCircle2,
  Database,
  ExternalLink,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';

const EXAMPLE_IDS = [
  { code: 'SLES-03936', label: 'Digimon World 2003 (PS1 PAL)' },
  { code: 'SLES-03936-FR', label: 'Digimon World 2003 (FR)' },
  { code: 'SCES-00867', label: 'Final Fantasy VII (PS1)' },
  { code: 'SNSP-ZL-UKV', label: 'Zelda ALttP (SNES UKV)' },
  { code: 'NUS-P-NZLP-EUR', label: 'Ocarina of Time (N64)' },
  { code: 'DOL-P-GALE-EUR', label: 'Smash Bros. Melee (GC)' },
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
  const [result, setResult] = useState<LookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cachingCover, setCachingCover] = useState(false);

  async function runSearch(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.lookup(trimmed, platformFilter || undefined);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup mislukt.');
    } finally {
      setLoading(false);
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
      puristTargetLanguage: defaultPuristLanguage,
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
    const boxLang = result?.parsed.probableBoxLanguage || defaultPuristLanguage;
    onStartDraft({
      status,
      title: candidate.title,
      platformId: pid,
      productId: result?.parsed.recognized ? result.parsed.normalizedId : '',
      region: result?.parsed.region && result.parsed.region !== 'Unknown' ? result.parsed.region : 'PAL',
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
      puristTargetLanguage: defaultPuristLanguage,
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
      puristTargetLanguage: defaultPuristLanguage,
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
          <h1 className="page-title">Product ID & Catalogus Lookup</h1>
          <p className="page-subtitle">
            Vul een serial/productcode (bv. <span className="mono">SLES-03936</span>,{' '}
            <span className="mono">SNSP-ZL-UKV</span>, <span className="mono">DOL-P-GALE-EUR</span>) of
            speltitel in om direct regio, taal, verwachte CIB-componenten en cover art te zien.
          </p>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 20 }}>
        <form onSubmit={handleSubmit} className="toolbar" style={{ marginBottom: 12 }}>
          <div className="search-wrap">
            <Search size={16} />
            <input
              id="lookup-query-input"
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Typ Product ID (SLES-03936, NUS-P-NZLP-EUR...) of titel (Digimon World 2003)..."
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
          <button id="lookup-submit-btn" type="submit" className="btn btn-primary" disabled={loading}>
            <Search size={15} /> {loading ? 'Zoeken...' : 'Opzoeken'}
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
          {/* Serial Decoder Card */}
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={17} style={{ color: 'var(--accent)' }} />
                <h2 className="panel-title">Serial / Product ID Analyse</h2>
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
                  <div className="metric-label">Verwachte doos/cover-taal</div>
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
                  className="btn btn-sm"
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
                    Catalogusmatches ({result.catalogMatches.length})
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
