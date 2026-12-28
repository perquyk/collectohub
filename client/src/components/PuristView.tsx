import { useMemo, useState } from 'react';
import type { CollectionItem, Platform } from '@shared/types';
import { CoverArt } from './CoverArt';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Sparkles,
} from 'lucide-react';

interface PuristViewProps {
  items: CollectionItem[];
  platforms: Platform[];
  onEditItem: (item: CollectionItem) => void;
}

export function PuristView({ items, platforms, onEditItem }: PuristViewProps) {
  const [filterKind, setFilterKind] = useState<string>('all');

  const platformMap = useMemo(
    () => new Map(platforms.map((p) => [p.id, p])),
    [platforms]
  );

  const upgradeItems = useMemo(() => {
    return items
      .filter((i) => i.status === 'owned' && i.puristEnabled && !i.evaluation.puristSatisfied)
      .filter((i) => {
        if (filterKind === 'all') return true;
        return i.evaluation.puristIssues.some((iss) => iss.kind === filterKind);
      });
  }, [items, filterKind]);

  const totalOpenTasks = upgradeItems.reduce(
    (sum, i) => sum + i.evaluation.puristIssues.length,
    0
  );

  const satisfiedCount = items.filter(
    (i) => i.status === 'owned' && i.puristEnabled && i.evaluation.puristSatisfied
  ).length;

  function buildPartSearchUrl(
    item: CollectionItem,
    componentName: string,
    wantedLanguage?: string,
    site: 'ebay' | 'vinted' = 'ebay'
  ) {
    const plat = platformMap.get(item.platformId)?.shortName || '';
    const cleanTitle = item.title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const terms = [cleanTitle, plat, componentName, wantedLanguage || ''].filter(Boolean).join(' ');
    const encoded = encodeURIComponent(terms);
    if (site === 'vinted') {
      return `https://www.vinted.be/catalog?search_text=${encoded}`;
    }
    return `https://www.ebay.nl/sch/i.html?_nkw=${encoded}`;
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Purist & Upgrades</h1>
          <p className="page-subtitle">
            Overzicht van alle ontbrekende handleidingen, afwijkende cover-talen, repro-onderdelen en editie-upgrades in je collectie.
          </p>
        </div>
        <div className="header-actions">
          <span className="badge badge-ok" style={{ padding: '6px 12px', fontSize: 12.5 }}>
            <CheckCircle2 size={14} /> {satisfiedCount} games Purist OK
          </span>
          <span className="badge badge-warn" style={{ padding: '6px 12px', fontSize: 12.5 }}>
            <AlertTriangle size={14} /> {totalOpenTasks} openstaande taken
          </span>
        </div>
      </div>

      <div className="toolbar">
        <div className="segmented">
          {[
            { id: 'all', label: 'Alles' },
            { id: 'missing', label: 'Ontbrekende onderdelen' },
            { id: 'wrong_language', label: 'Taal-upgrades' },
            { id: 'repro', label: 'Repro vervangen' },
            { id: 'edition_mismatch', label: 'Editie-upgrade' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={filterKind === tab.id ? 'active' : ''}
              onClick={() => setFilterKind(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {upgradeItems.length === 0 ? (
        <div className="empty-state">
          <Sparkles size={32} style={{ color: 'var(--ok)' }} />
          <h3>Geen openstaande Purist-upgrades</h3>
          <p>
            Alle games met actief Purist-doel in deze filter voldoen volledig aan je CIB- en taaleisen!
          </p>
        </div>
      ) : (
        <div className="purist-list">
          {upgradeItems.map((item) => {
            const plat = platformMap.get(item.platformId);
            const issues =
              filterKind === 'all'
                ? item.evaluation.puristIssues
                : item.evaluation.puristIssues.filter((iss) => iss.kind === filterKind);

            return (
              <div key={item.id} className="purist-card">
                <div className="purist-thumb">
                  <CoverArt
                    coverUrl={item.coverUrl}
                    title={item.title}
                    platformShortName={plat?.shortName || item.platformId}
                    family={plat?.family}
                    productId={item.productId}
                    compact
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{item.title}</h3>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        <span className="badge badge-neutral">{plat?.shortName || item.platformId}</span>
                        {item.productId && (
                          <span className="badge badge-neutral mono">{item.productId}</span>
                        )}
                        <span className="badge badge-info">
                          Doel: {item.puristTargetLanguage}
                          {item.puristRequireCib ? ' + CIB' : ''}
                          {item.puristTargetEdition ? ` · ${item.puristTargetEdition}` : ''}
                        </span>
                        <span
                          className={`badge ${
                            item.evaluation.completeness === 'CIB' ? 'badge-ok' : 'badge-warn'
                          }`}
                        >
                          Nu: {item.evaluation.completeness} ({item.evaluation.cibProgress.present}/
                          {item.evaluation.cibProgress.required})
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onEditItem(item)}
                    >
                      <Pencil size={13} /> Componenten bijwerken
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {issues.map((issue, idx) => (
                      <div key={idx} className="issue-item">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className={`badge ${
                              issue.kind === 'missing' || issue.kind === 'repro'
                                ? 'badge-danger'
                                : 'badge-warn'
                            }`}
                          >
                            {issue.kind === 'missing'
                              ? 'Ontbreekt'
                              : issue.kind === 'wrong_language'
                              ? 'Taal'
                              : issue.kind === 'repro'
                              ? 'Repro'
                              : 'Editie'}
                          </span>
                          <span>{issue.summary}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <a
                            className="btn btn-sm"
                            href={buildPartSearchUrl(
                              item,
                              issue.componentName,
                              issue.wantedLanguage,
                              'ebay'
                            )}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Zoek op eBay <ExternalLink size={11} />
                          </a>
                          <a
                            className="btn btn-sm"
                            href={buildPartSearchUrl(
                              item,
                              issue.componentName,
                              issue.wantedLanguage,
                              'vinted'
                            )}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Vinted <ExternalLink size={11} />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
