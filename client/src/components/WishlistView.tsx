import { useMemo, useState, type FormEvent } from 'react';
import { api } from '../api';
import { formatCurrency } from '@shared/purist';
import type { CollectionItem, Platform } from '@shared/types';
import { CoverArt } from './CoverArt';
import {
  Bookmark,
  ExternalLink,
  Plus,
  ShoppingBag,
  X,
} from 'lucide-react';

interface WishlistViewProps {
  items: CollectionItem[];
  platforms: Platform[];
  currency: string;
  onAddWishlist: () => void;
  onEditItem: (item: CollectionItem) => void;
  onPromoted: (item: CollectionItem) => void;
}

const PRIORITY_LABELS: Record<1 | 2 | 3, { label: string; cls: string }> = {
  1: { label: 'Hoog (Grail)', cls: 'badge-accent' },
  2: { label: 'Normaal', cls: 'badge-info' },
  3: { label: 'Laag', cls: 'badge-neutral' },
};

export function WishlistView({
  items,
  platforms,
  currency,
  onAddWishlist,
  onEditItem,
  onPromoted,
}: WishlistViewProps) {
  const [platformFilter, setPlatformFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [buyingItem, setBuyingItem] = useState<CollectionItem | null>(null);
  const [pricePaid, setPricePaid] = useState('');
  const [purchaseSource, setPurchaseSource] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  const platformMap = useMemo(
    () => new Map(platforms.map((p) => [p.id, p])),
    [platforms]
  );

  const wishlistItems = useMemo(() => {
    return items
      .filter((i) => i.status === 'wishlist')
      .filter((i) => (!platformFilter || i.platformId === platformFilter))
      .filter((i) => (!priorityFilter || String(i.wishlistPriority) === priorityFilter))
      .sort((a, b) => a.wishlistPriority - b.wishlistPriority || a.title.localeCompare(b.title));
  }, [items, platformFilter, priorityFilter]);

  const totalBudget = wishlistItems.reduce(
    (sum, i) => sum + (i.targetMaxPrice ?? i.estimatedCib ?? i.estimatedLoose ?? 0),
    0
  );

  async function handleConfirmPurchase(e: FormEvent) {
    e.preventDefault();
    if (!buyingItem) return;
    setBusy(true);
    try {
      const res = await api.moveToCollection(buyingItem.id, {
        pricePaid: pricePaid === '' ? null : Number(pricePaid),
        purchaseSource,
        purchaseDate,
      });
      setBuyingItem(null);
      onPromoted(res.item);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Wishlist</h1>
          <p className="page-subtitle">
            Houd bij welke games je nog zoekt, stel je maximumbudget in en verplaats ze met één klik naar je collectie zodra je ze scoort.
          </p>
        </div>
        <div className="header-actions">
          <span className="badge badge-neutral mono" style={{ padding: '6px 12px', fontSize: 12.5 }}>
            Geschat budget: {formatCurrency(totalBudget, currency)}
          </span>
          <button type="button" className="btn btn-primary" onClick={onAddWishlist}>
            <Plus size={15} /> Toevoegen aan Wishlist
          </button>
        </div>
      </div>

      <div className="toolbar">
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
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="">Alle prioriteiten</option>
          <option value="1">Hoog (Grail)</option>
          <option value="2">Normaal</option>
          <option value="3">Laag</option>
        </select>
      </div>

      {wishlistItems.length === 0 ? (
        <div className="empty-state">
          <Bookmark size={32} style={{ color: 'var(--text-muted)' }} />
          <h3>Je wishlist is nog leeg</h3>
          <p>
            Voeg games toe die je nog wilt scoren — of gebruik de Product ID Lookup om ze direct inclusief richtprijs op je lijst te zetten.
          </p>
          <button type="button" className="btn btn-primary" onClick={onAddWishlist}>
            <Plus size={15} /> Eerste wishlist-game toevoegen
          </button>
        </div>
      ) : (
        <div className="shelf-grid">
          {wishlistItems.map((item) => {
            const plat = platformMap.get(item.platformId);
            const prio = PRIORITY_LABELS[item.wishlistPriority] || PRIORITY_LABELS[2];
            const marketRef = item.estimatedCib ?? item.estimatedLoose;
            const withinBudget =
              item.targetMaxPrice !== null && marketRef !== null && marketRef <= item.targetMaxPrice;
            const searchQuery = encodeURIComponent(
              `${item.title} ${plat?.shortName || ''} ${item.region}`
            );

            return (
              <div key={item.id} className="game-card" onClick={() => onEditItem(item)}>
                <div className="game-card-cover">
                  <CoverArt
                    coverUrl={item.coverUrl}
                    title={item.title}
                    platformShortName={plat?.shortName || item.platformId}
                    family={plat?.family}
                    productId={item.productId}
                  />
                  <span className="game-card-platform-tag">{plat?.shortName || item.platformId}</span>
                  <span className="game-card-region-tag">{item.region}</span>
                </div>

                <div className="game-card-body">
                  <h3 className="game-card-title">{item.title}</h3>
                  <div className="badge-row">
                    <span className={`badge ${prio.cls}`}>{prio.label}</span>
                    {item.puristEnabled && (
                      <span className="badge badge-neutral">
                        Zoekt: {item.puristTargetLanguage}
                        {item.puristRequireCib ? ' CIB' : ''}
                      </span>
                    )}
                    {withinBudget && <span className="badge badge-ok">Binnen budget</span>}
                  </div>

                  <div style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Max. budget</span>
                      <strong className="mono">{formatCurrency(item.targetMaxPrice, currency)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Richtprijs CIB</span>
                      <span className="mono">{formatCurrency(item.estimatedCib, currency)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Richtprijs Loose</span>
                      <span className="mono">{formatCurrency(item.estimatedLoose, currency)}</span>
                    </div>
                  </div>

                  <div
                    className="game-card-footer"
                    style={{ gap: 6 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-sm btn-ok"
                      style={{ flex: 1 }}
                      onClick={() => {
                        setBuyingItem(item);
                        setPricePaid(item.targetMaxPrice ? String(item.targetMaxPrice) : '');
                        setPurchaseSource('');
                        setPurchaseDate(new Date().toISOString().slice(0, 10));
                      }}
                    >
                      <ShoppingBag size={13} /> Gekocht!
                    </button>
                    <a
                      className="btn btn-sm"
                      href={`https://www.vinted.be/catalog?search_text=${searchQuery}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Zoek op Vinted"
                    >
                      Vinted <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Promote to Collection Modal */}
      {buyingItem && (
        <div className="modal-backdrop" onClick={() => setBuyingItem(null)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Gekocht: {buyingItem.title}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setBuyingItem(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmPurchase}>
              <div className="modal-body">
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                  Deze game wordt verplaatst naar je collectie. Daarna kun je direct per component de exacte taal en staat bijwerken.
                </p>
                <label className="field">
                  <span className="field-label">Betaalde prijs ({currency})</span>
                  <input
                    className="input mono"
                    type="number"
                    step="0.01"
                    min="0"
                    value={pricePaid}
                    onChange={(e) => setPricePaid(e.target.value)}
                    placeholder="bv. 42.50"
                    autoFocus
                  />
                </label>
                <label className="field">
                  <span className="field-label">Aankoopdatum</span>
                  <input
                    className="input"
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Gekocht via</span>
                  <input
                    className="input"
                    value={purchaseSource}
                    onChange={(e) => setPurchaseSource(e.target.value)}
                    placeholder="bv. Rommelmarkt, Vinted, 2dehands"
                  />
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setBuyingItem(null)}>
                  Annuleren
                </button>
                <button type="submit" className="btn btn-ok" disabled={busy}>
                  <ShoppingBag size={14} /> {busy ? 'Verplaatsen...' : 'Naar collectie verplaatsen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
