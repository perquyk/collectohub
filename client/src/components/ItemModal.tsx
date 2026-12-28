import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import { evaluateItem, formatCurrency } from '@shared/purist';
import {
  CATEGORY_LABELS,
  COMPONENT_STATUS_LABELS,
  CONDITION_LABELS,
  LANGUAGE_LABELS,
  type CollectionItem,
  type ComponentCategory,
  type ComponentCondition,
  type ComponentStatus,
  type ItemComponent,
  type ItemStatus,
  type LanguageCode,
  type Platform,
  type RegionCode,
} from '@shared/types';
import { CoverArt } from './CoverArt';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

const ALL_LANGUAGES: LanguageCode[] = [
  'EN',
  'NL',
  'FR',
  'DE',
  'ES',
  'IT',
  'JP',
  'MULTI',
  'NONE',
];

const MULTI_LANG_CHOICES: LanguageCode[] = ['EN', 'NL', 'FR', 'DE', 'ES', 'IT', 'JP'];

const REGIONS: RegionCode[] = ['PAL', 'NTSC-U', 'NTSC-J', 'Region-Free', 'Unknown'];

const COPY_LABEL_PRESETS = [
  'Hoofdexemplaar',
  'Playable',
  'Sealed',
  'Frankenstein / Donor',
  'Dubbel / Te koop',
];

export interface ItemDraft {
  id?: number;
  status: ItemStatus;
  title: string;
  platformId: string;
  productId: string;
  barcode: string;
  region: RegionCode;
  edition: string;
  copyLabel: string;
  isSealed: boolean;
  coverUrl: string;
  pricePaid: string;
  purchaseDate: string;
  purchaseSource: string;
  targetMaxPrice: string;
  estimatedValue: string;
  estimatedLoose: string;
  estimatedCib: string;
  estimatedNew: string;
  puristEnabled: boolean;
  puristTargetLanguage: LanguageCode;
  puristRequireCib: boolean;
  puristTargetEdition: string;
  wishlistPriority: 1 | 2 | 3;
  notes: string;
  tagsText: string;
  components: ItemComponent[];
}

export function createDraftFromItem(item: CollectionItem): ItemDraft {
  return {
    id: item.id,
    status: item.status,
    title: item.title,
    platformId: item.platformId,
    productId: item.productId,
    barcode: item.barcode || '',
    region: item.region,
    edition: item.edition,
    copyLabel: item.copyLabel || '',
    isSealed: Boolean(item.isSealed),
    coverUrl: item.coverUrl,
    pricePaid: item.pricePaid !== null ? String(item.pricePaid) : '',
    purchaseDate: item.purchaseDate || '',
    purchaseSource: item.purchaseSource || '',
    targetMaxPrice: item.targetMaxPrice !== null ? String(item.targetMaxPrice) : '',
    estimatedValue: item.estimatedValue !== null ? String(item.estimatedValue) : '',
    estimatedLoose: item.estimatedLoose !== null ? String(item.estimatedLoose) : '',
    estimatedCib: item.estimatedCib !== null ? String(item.estimatedCib) : '',
    estimatedNew: item.estimatedNew !== null ? String(item.estimatedNew) : '',
    puristEnabled: item.puristEnabled,
    puristTargetLanguage: item.puristTargetLanguage,
    puristRequireCib: item.puristRequireCib,
    puristTargetEdition: item.puristTargetEdition,
    wishlistPriority: item.wishlistPriority,
    notes: item.notes,
    tagsText: item.tags.join(', '),
    components: item.components.map((c) => ({ ...c, languagesIncluded: [...(c.languagesIncluded || [])] })),
  };
}

export function buildComponentsFromPlatform(
  platform: Platform | undefined,
  defaultLang: LanguageCode,
  status: ItemStatus
): ItemComponent[] {
  if (!platform) return [];
  return platform.defaultComponents.map((tpl, idx) => ({
    name: tpl.name,
    category: tpl.category,
    requiredForCib: tpl.requiredForCib,
    status: status === 'wishlist' || !tpl.requiredForCib ? 'missing' : 'present',
    language: tpl.languageRelevant ? defaultLang : tpl.defaultLanguage || 'NONE',
    languagesIncluded: [],
    condition: status === 'wishlist' || !tpl.requiredForCib ? null : 'good',
    notes: '',
    sortOrder: idx,
  }));
}

interface ItemModalProps {
  initialDraft: ItemDraft;
  platforms: Platform[];
  currency: string;
  siblingCopies?: CollectionItem[];
  onClose: () => void;
  onSaved: (item: CollectionItem) => void;
  onDuplicated?: (newCopy: CollectionItem) => void;
  onSwapped?: (updatedSource: CollectionItem) => void;
  onDeleted?: (id: number) => void;
}

export function ItemModal({
  initialDraft,
  platforms,
  currency,
  siblingCopies = [],
  onClose,
  onSaved,
  onDuplicated,
  onSwapped,
  onDeleted,
}: ItemModalProps) {
  const [draft, setDraft] = useState<ItemDraft>(initialDraft);
  const [remoteCoverInput, setRemoteCoverInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [lookupMsg, setLookupMsg] = useState('');
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [swapTargetId, setSwapTargetId] = useState<number>(siblingCopies[0]?.id || 0);

  const selectedPlatform = useMemo(
    () => platforms.find((p) => p.id === draft.platformId),
    [platforms, draft.platformId]
  );

  const liveEval = useMemo(() => {
    const num = (s: string) => (s.trim() === '' ? null : Number(s));
    return evaluateItem({
      status: draft.status,
      edition: draft.edition,
      isSealed: draft.isSealed,
      pricePaid: num(draft.pricePaid),
      estimatedValue: num(draft.estimatedValue),
      estimatedLoose: num(draft.estimatedLoose),
      estimatedCib: num(draft.estimatedCib),
      estimatedNew: num(draft.estimatedNew),
      puristEnabled: draft.puristEnabled,
      puristTargetLanguage: draft.puristTargetLanguage,
      puristRequireCib: draft.puristRequireCib,
      puristTargetEdition: draft.puristTargetEdition,
      components: draft.components,
    });
  }, [draft]);

  function handlePlatformChange(newPlatformId: string) {
    const plat = platforms.find((p) => p.id === newPlatformId);
    setDraft((prev) => ({
      ...prev,
      platformId: newPlatformId,
      components:
        prev.components.length === 0
          ? buildComponentsFromPlatform(plat, prev.puristTargetLanguage, prev.status)
          : prev.components,
    }));
  }

  function applyPlatformTemplate() {
    setDraft((prev) => ({
      ...prev,
      components: buildComponentsFromPlatform(
        selectedPlatform,
        prev.puristTargetLanguage,
        prev.status
      ),
    }));
  }

  function updateComponent(index: number, patch: Partial<ItemComponent>) {
    setDraft((prev) => ({
      ...prev,
      components: prev.components.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    }));
  }

  function toggleMultiLang(index: number, lang: LanguageCode) {
    setDraft((prev) => ({
      ...prev,
      components: prev.components.map((c, i) => {
        if (i !== index) return c;
        const set = new Set(c.languagesIncluded || []);
        if (set.has(lang)) set.delete(lang);
        else set.add(lang);
        return { ...c, languagesIncluded: Array.from(set) };
      }),
    }));
  }

  function addComponent() {
    setDraft((prev) => ({
      ...prev,
      components: [
        ...prev.components,
        {
          name: 'Extra onderdeel',
          category: 'insert',
          requiredForCib: false,
          status: 'present',
          language: prev.puristTargetLanguage,
          languagesIncluded: [],
          condition: 'good',
          notes: '',
          sortOrder: prev.components.length,
        },
      ],
    }));
  }

  function removeComponent(index: number) {
    setDraft((prev) => ({
      ...prev,
      components: prev.components.filter((_, i) => i !== index),
    }));
  }

  async function handleQuickSerialLookup() {
    const q = draft.productId.trim() || draft.title.trim();
    if (!q) return;
    setLookupMsg('Opzoeken...');
    setError('');
    try {
      const res = await api.lookup(q, draft.platformId || undefined);
      const match = res.catalogMatches[0];
      if (match) {
        setDraft((prev) => ({
          ...prev,
          title: prev.title || match.title,
          platformId: match.platformId || prev.platformId,
          productId: match.productId,
          region: match.region,
          coverUrl: prev.coverUrl || match.coverUrl,
          estimatedLoose:
            prev.estimatedLoose || (match.estimatedLooseEur !== null ? String(match.estimatedLooseEur) : ''),
          estimatedCib:
            prev.estimatedCib || (match.estimatedCibEur !== null ? String(match.estimatedCibEur) : ''),
          estimatedNew:
            prev.estimatedNew || (match.estimatedNewEur !== null ? String(match.estimatedNewEur) : ''),
          components:
            match.expectedComponents.length > 0
              ? match.expectedComponents.map((tpl, idx) => ({
                  name: tpl.name,
                  category: tpl.category,
                  requiredForCib: tpl.requiredForCib,
                  status: prev.status === 'wishlist' ? 'missing' : 'present',
                  language:
                    tpl.category === 'media'
                      ? match.discLanguages.length > 1
                        ? 'MULTI'
                        : match.discLanguages[0] || 'EN'
                      : tpl.category === 'manual'
                      ? match.manualLanguage
                      : tpl.languageRelevant
                      ? match.boxLanguage
                      : 'NONE',
                  languagesIncluded: tpl.category === 'media' ? match.discLanguages : [],
                  condition: prev.status === 'wishlist' ? null : 'good',
                  notes: '',
                  sortOrder: idx,
                }))
              : prev.components,
        }));
        setLookupMsg(`Catalogusmatch gevonden: ${match.title} (${match.productId})`);
      } else if (res.parsed.recognized) {
        const plat = platforms.find((p) => p.id === res.parsed.platformId);
        setDraft((prev) => ({
          ...prev,
          productId: res.parsed.normalizedId,
          platformId: res.parsed.platformId || prev.platformId,
          region: res.parsed.region !== 'Unknown' ? res.parsed.region : prev.region,
          components:
            plat && prev.components.length === 0
              ? buildComponentsFromPlatform(plat, res.parsed.probableBoxLanguage, prev.status)
              : prev.components,
        }));
        setLookupMsg(
          `Serial herkend: ${res.parsed.platformGuessName} · ${res.parsed.region}${
            res.parsed.countryLabel ? ` · ${res.parsed.countryLabel}` : ''
          }`
        );
      } else {
        setLookupMsg('Geen directe match gevonden in catalogus — vul handmatig aan of gebruik de Lookup-pagina.');
      }
    } catch (err) {
      setLookupMsg(err instanceof Error ? err.message : 'Lookup mislukt.');
    }
  }

  async function handleUploadCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.uploadCover(file);
      setDraft((prev) => ({ ...prev, coverUrl: res.coverUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload mislukt.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFetchRemoteCover() {
    if (!remoteCoverInput.trim()) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.fetchRemoteCover(remoteCoverInput.trim());
      setDraft((prev) => ({ ...prev, coverUrl: res.coverUrl }));
      setRemoteCoverInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon afbeelding niet downloaden.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoCover() {
    if (!draft.title.trim() && !draft.productId.trim()) {
      setLookupMsg('Vul eerst een titel of Product ID in om cover art op te zoeken.');
      return;
    }
    setError('');
    setLookupMsg('Cover art zoeken en lokaal cachen...');
    setBusy(true);
    try {
      const res = await api.autoCover({
        title: draft.title.trim(),
        platformId: draft.platformId,
        productId: draft.productId.trim(),
      });
      setDraft((prev) => ({ ...prev, coverUrl: res.coverUrl }));
      setLookupMsg('Cover art gevonden en lokaal opgeslagen!');
    } catch (err) {
      setLookupMsg(err instanceof Error ? err.message : 'Geen cover art gevonden.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePriceChartingFetch() {
    const q = [draft.title, selectedPlatform?.shortName].filter(Boolean).join(' ');
    if (!q) return;
    setLookupMsg('PriceCharting API opvragen...');
    try {
      const data = await api.lookupPriceCharting(q);
      setDraft((prev) => ({
        ...prev,
        estimatedLoose: data.looseEur !== null ? String(data.looseEur) : prev.estimatedLoose,
        estimatedCib: data.cibEur !== null ? String(data.cibEur) : prev.estimatedCib,
        estimatedNew: data.newEur !== null ? String(data.newEur) : prev.estimatedNew,
      }));
      setLookupMsg(`Richtprijzen opgehaald via PriceCharting (${data.productName || q}).`);
    } catch (err) {
      setLookupMsg(err instanceof Error ? err.message : 'PriceCharting API niet actief.');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);

    const payload = {
      status: draft.status,
      title: draft.title.trim(),
      platformId: draft.platformId,
      productId: draft.productId.trim().toUpperCase(),
      barcode: draft.barcode.replace(/[\s-]+/g, '').trim(),
      region: draft.region,
      edition: draft.edition.trim() || 'Standard',
      copyLabel: draft.copyLabel.trim(),
      isSealed: draft.isSealed,
      coverUrl: draft.coverUrl.trim(),
      pricePaid: draft.pricePaid === '' ? null : Number(draft.pricePaid),
      purchaseDate: draft.purchaseDate || null,
      purchaseSource: draft.purchaseSource.trim(),
      targetMaxPrice: draft.targetMaxPrice === '' ? null : Number(draft.targetMaxPrice),
      estimatedValue: draft.estimatedValue === '' ? null : Number(draft.estimatedValue),
      estimatedLoose: draft.estimatedLoose === '' ? null : Number(draft.estimatedLoose),
      estimatedCib: draft.estimatedCib === '' ? null : Number(draft.estimatedCib),
      estimatedNew: draft.estimatedNew === '' ? null : Number(draft.estimatedNew),
      puristEnabled: draft.puristEnabled,
      puristTargetLanguage: draft.puristTargetLanguage,
      puristRequireCib: draft.puristRequireCib,
      puristTargetEdition: draft.puristTargetEdition.trim(),
      wishlistPriority: draft.wishlistPriority,
      notes: draft.notes,
      tags: draft.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      components: draft.components.map((c, idx) => ({ ...c, sortOrder: idx })),
    };

    try {
      const res = draft.id
        ? await api.updateItem(draft.id, payload)
        : await api.createItem(payload);
      onSaved(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opslaan mislukt.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateCopy() {
    if (!draft.id) return;
    setError('');
    setBusy(true);
    try {
      const nextLabel = draft.isSealed
        ? 'Playable'
        : draft.copyLabel === 'Hoofdexemplaar'
        ? 'Frankenstein / Donor'
        : '2e Exemplaar';
      const res = await api.duplicateItem(draft.id, {
        copyLabel: nextLabel,
        isSealed: false,
      });
      onDuplicated?.(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon geen extra exemplaar aanmaken.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSwapComponent(compIdx: number) {
    if (!draft.id || !swapTargetId) return;
    setError('');
    setBusy(true);
    try {
      const res = await api.swapComponent(draft.id, {
        targetItemId: swapTargetId,
        sourceComponentIndex: compIdx,
      });
      setDraft(createDraftFromItem(res.sourceItem));
      setLookupMsg(
        `Frankenstein-wissel uitgevoerd voor "${draft.components[compIdx]?.name}"! Beide exemplaren zijn bijgewerkt.`
      );
      onSwapped?.(res.sourceItem);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wisselen mislukt.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!draft.id) return;
    if (!window.confirm(`Weet je zeker dat je "${draft.title}" wilt verwijderen?`)) return;
    setBusy(true);
    try {
      await api.deleteItem(draft.id);
      onDeleted?.(draft.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verwijderen mislukt.');
      setBusy(false);
    }
  }

  const priceSearchTerm = encodeURIComponent(
    [draft.title || draft.productId, selectedPlatform?.shortName || ''].filter(Boolean).join(' ')
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {draft.id ? draft.title || 'Item bewerken' : 'Nieuwe game toevoegen'}
            </h2>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Sluiten">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div className="modal-body">
            {error && <div className="alert alert-danger">{error}</div>}
            {lookupMsg && <div className="alert alert-info">{lookupMsg}</div>}

            {/* Top section: Cover + Core info */}
            <div className="item-modal-top">
              <div className="item-modal-cover-col">
                <div className="item-modal-cover-box">
                  <CoverArt
                    coverUrl={draft.coverUrl}
                    title={draft.title || 'Nieuwe game'}
                    platformShortName={selectedPlatform?.shortName || draft.platformId.toUpperCase()}
                    family={selectedPlatform?.family}
                    productId={draft.productId}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  style={{ width: '100%' }}
                  onClick={handleAutoCover}
                  disabled={busy}
                >
                  <Search size={13} /> Auto cover
                </button>
                <label className="btn btn-sm" style={{ width: '100%' }}>
                  <Upload size={13} /> Upload cover
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleUploadCover}
                  />
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    className="input"
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                    placeholder="Cover URL..."
                    value={remoteCoverInput}
                    onChange={(e) => setRemoteCoverInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-icon"
                    title="Download & cache lokaal"
                    onClick={handleFetchRemoteCover}
                    disabled={busy || !remoteCoverInput.trim()}
                  >
                    <Download size={13} />
                  </button>
                </div>
              </div>

              <div className="form-grid">
                <label className="field" style={{ gridColumn: '1 / -1' }}>
                  <span className="field-label">Titel *</span>
                  <input
                    id="item-title"
                    className="input"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="bv. Digimon World 2003"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Product ID / Serial</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="item-product-id"
                      className="input mono"
                      value={draft.productId}
                      onChange={(e) => setDraft({ ...draft, productId: e.target.value })}
                      placeholder="bv. SLES-03936"
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleQuickSerialLookup}
                      title="Herken serial en vul catalogusgegevens in"
                    >
                      <Search size={13} /> Herken
                    </button>
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Barcode (EAN / UPC)</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="item-barcode"
                      className="input mono"
                      inputMode="numeric"
                      value={draft.barcode}
                      onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
                      placeholder="bv. 0045496390907"
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setScannerOpen(true)}
                      title="Scan barcode via camera of foto"
                    >
                      <ScanBarcode size={14} /> Scan
                    </button>
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Platform *</span>
                  <select
                    id="item-platform"
                    className="select"
                    value={draft.platformId}
                    onChange={(e) => handlePlatformChange(e.target.value)}
                  >
                    {platforms.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.shortName})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Status</span>
                  <select
                    id="item-status"
                    className="select"
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as ItemStatus })}
                  >
                    <option value="owned">In mijn collectie</option>
                    <option value="wishlist">Op mijn wishlist</option>
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Regio</span>
                  <select
                    id="item-region"
                    className="select"
                    value={draft.region}
                    onChange={(e) => setDraft({ ...draft, region: e.target.value as RegionCode })}
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Editie</span>
                  <input
                    id="item-edition"
                    className="input"
                    value={draft.edition}
                    onChange={(e) => setDraft({ ...draft, edition: e.target.value })}
                    placeholder="bv. Black Label, Platinum, Player's Choice"
                  />
                </label>

                <label className="field">
                  <span className="field-label">Exemplaar-label (voor dubbels / sealed)</span>
                  <input
                    id="item-copy-label"
                    className="input"
                    list="copy-label-presets"
                    value={draft.copyLabel}
                    onChange={(e) => setDraft({ ...draft, copyLabel: e.target.value })}
                    placeholder="bv. Sealed, Playable, Frankenstein / Donor"
                  />
                  <datalist id="copy-label-presets">
                    {COPY_LABEL_PRESETS.map((preset) => (
                      <option key={preset} value={preset} />
                    ))}
                  </datalist>
                </label>

                <label className="field">
                  <span className="field-label">Tags (komma-gescheiden)</span>
                  <input
                    className="input"
                    value={draft.tagsText}
                    onChange={(e) => setDraft({ ...draft, tagsText: e.target.value })}
                    placeholder="bv. rpg, jeugdsentiment, rommelmarkt"
                  />
                </label>

                {draft.status === 'owned' && (
                  <div className="field" style={{ justifyContent: 'flex-end', paddingBottom: 6 }}>
                    <label className="checkbox-row">
                      <input
                        id="item-is-sealed"
                        type="checkbox"
                        checked={draft.isSealed}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            isSealed: e.target.checked,
                            copyLabel:
                              e.target.checked && !prev.copyLabel ? 'Sealed' : prev.copyLabel,
                          }))
                        }
                      />
                      Sealed / Nieuw in fabrieksfolie (rekent met Nieuw-richtprijs)
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* Live CIB & Purist Summary */}
            <div
              className={`alert ${
                liveEval.puristSatisfied && liveEval.completeness === 'CIB'
                  ? 'alert-ok'
                  : 'alert-warn'
              }`}
              style={{ flexDirection: 'column', gap: 6 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  {liveEval.puristSatisfied ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span>
                    Staat: {liveEval.completeness} ({liveEval.cibProgress.present}/{liveEval.cibProgress.required} CIB-onderdelen)
                  </span>
                  {draft.puristEnabled && (
                    <span>
                      · Purist-doel ({draft.puristTargetLanguage}):{' '}
                      {liveEval.puristSatisfied ? 'Voldoet!' : `${liveEval.puristIssues.length} punt(en) open`}
                    </span>
                  )}
                </div>
                {liveEval.effectiveEstimatedValue !== null && (
                  <span className="mono" style={{ fontWeight: 700 }}>
                    Richtwaarde: {formatCurrency(liveEval.effectiveEstimatedValue, currency)}
                  </span>
                )}
              </div>
              {liveEval.puristIssues.length > 0 && (
                <ul style={{ margin: '2px 0 0 18px', padding: 0, fontSize: 12.5 }}>
                  {liveEval.puristIssues.map((iss, idx) => (
                    <li key={idx}>{iss.summary}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Purist Goal Settings */}
            <div className="panel" style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Purist-doel</strong>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.puristEnabled}
                    onChange={(e) => setDraft({ ...draft, puristEnabled: e.target.checked })}
                  />
                  Purist-controle actief voor deze game
                </label>
              </div>
              {draft.puristEnabled && (
                <div className="form-grid-3">
                  <label className="field">
                    <span className="field-label">Gewenste taal</span>
                    <select
                      className="select"
                      value={draft.puristTargetLanguage}
                      onChange={(e) =>
                        setDraft({ ...draft, puristTargetLanguage: e.target.value as LanguageCode })
                      }
                    >
                      {ALL_LANGUAGES.filter((l) => l !== 'MULTI').map((code) => (
                        <option key={code} value={code}>
                          {LANGUAGE_LABELS[code]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Gewenste editie (optioneel)</span>
                    <input
                      className="input"
                      value={draft.puristTargetEdition}
                      onChange={(e) => setDraft({ ...draft, puristTargetEdition: e.target.value })}
                      placeholder="bv. Black Label"
                    />
                  </label>
                  <div className="field" style={{ justifyContent: 'flex-end', paddingBottom: 6 }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.puristRequireCib}
                        onChange={(e) => setDraft({ ...draft, puristRequireCib: e.target.checked })}
                      />
                      Moet volledig CIB zijn
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Components Matrix */}
            <div>
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <div>
                  <h3 className="panel-title">Onderdelen & Taal per component</h3>
                  <span className="field-hint">
                    Geef per onderdeel aan of het aanwezig is, welke taal het heeft (kies Multilang voor discs met meerdere talen), en de conditie.
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={applyPlatformTemplate}>
                    Laad {selectedPlatform?.shortName || 'platform'}-sjabloon
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={addComponent}>
                    <Plus size={13} /> Onderdeel
                  </button>
                </div>
              </div>

              {draft.id && siblingCopies.length > 0 && (
                <div
                  className="alert alert-info"
                  style={{
                    marginBottom: 10,
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ArrowLeftRight size={16} />
                    <span>
                      <strong>Frankenstein-modus:</strong> Je bezit {siblingCopies.length + 1} exemplaren van deze game. Ruil losse onderdelen met:
                    </span>
                  </div>
                  <select
                    className="select"
                    style={{ width: 'auto', minWidth: 210, padding: '5px 8px', fontSize: 12.5 }}
                    value={swapTargetId}
                    onChange={(e) => setSwapTargetId(Number(e.target.value))}
                  >
                    {siblingCopies.map((sib) => (
                      <option key={sib.id} value={sib.id}>
                        #{sib.id} · {sib.copyLabel || sib.edition} ({sib.evaluation.completeness})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="component-list">
                {draft.components.map((comp, idx) => (
                  <div key={idx} className={`component-row status-${comp.status}`}>
                    <input
                      className="input"
                      style={{ padding: '6px 8px', fontSize: 13 }}
                      value={comp.name}
                      onChange={(e) => updateComponent(idx, { name: e.target.value })}
                      placeholder="Naam onderdeel"
                    />
                    <select
                      className="select"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      value={comp.category}
                      onChange={(e) =>
                        updateComponent(idx, { category: e.target.value as ComponentCategory })
                      }
                    >
                      {(Object.keys(CATEGORY_LABELS) as ComponentCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      value={comp.status}
                      onChange={(e) =>
                        updateComponent(idx, { status: e.target.value as ComponentStatus })
                      }
                    >
                      {(Object.keys(COMPONENT_STATUS_LABELS) as ComponentStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {COMPONENT_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      value={comp.language}
                      onChange={(e) => {
                        const lang = e.target.value as LanguageCode;
                        updateComponent(idx, {
                          language: lang,
                          languagesIncluded:
                            lang === 'MULTI' && comp.languagesIncluded.length === 0
                              ? ['EN', 'FR', 'DE', 'ES', 'IT']
                              : comp.languagesIncluded,
                        });
                      }}
                    >
                      {ALL_LANGUAGES.map((l) => (
                        <option key={l} value={l}>
                          {LANGUAGE_LABELS[l]}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      value={comp.condition || ''}
                      onChange={(e) =>
                        updateComponent(idx, {
                          condition: (e.target.value || null) as ComponentCondition | null,
                        })
                      }
                    >
                      <option value="">Conditie —</option>
                      {(Object.keys(CONDITION_LABELS) as ComponentCondition[]).map((cond) => (
                        <option key={cond} value={cond}>
                          {CONDITION_LABELS[cond]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => removeComponent(idx)}
                      title="Verwijder onderdeel"
                    >
                      <Trash2 size={14} />
                    </button>

                    <div className="multilang-bar">
                      <label className="checkbox-row" style={{ fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={comp.requiredForCib}
                          onChange={(e) =>
                            updateComponent(idx, { requiredForCib: e.target.checked })
                          }
                        />
                        Vereist voor CIB
                      </label>
                      {draft.id && siblingCopies.length > 0 && swapTargetId > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '2px 8px', fontSize: 11.5 }}
                          disabled={busy}
                          onClick={() => handleSwapComponent(idx)}
                          title="Ruil dit onderdeel met het gekozen andere exemplaar (Frankenstein)"
                        >
                          <ArrowLeftRight size={11} /> Ruil met ander exemplaar
                        </button>
                      )}
                      {comp.language === 'MULTI' && (
                        <>
                          <span style={{ marginLeft: 8 }}>Talen op dit onderdeel:</span>
                          {MULTI_LANG_CHOICES.map((ml) => {
                            const active = comp.languagesIncluded?.includes(ml);
                            return (
                              <button
                                key={ml}
                                type="button"
                                className={`lang-chip ${active ? 'selected' : ''}`}
                                onClick={() => toggleMultiLang(idx, ml)}
                              >
                                {ml}
                              </button>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pricing & Purchase Info */}
            <div className="panel" style={{ padding: '14px 16px' }}>
              <div className="panel-header" style={{ marginBottom: 10 }}>
                <strong style={{ fontSize: 14 }}>Aankoop & Richtprijzen ({currency})</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handlePriceChartingFetch}
                    title="Gebruikt PriceCharting API indien geconfigureerd bij Instellingen"
                  >
                    Sync PriceCharting API
                  </button>
                  <a
                    className="btn btn-sm"
                    href={`https://www.pricecharting.com/search-products?q=${priceSearchTerm}&type=prices`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    PriceCharting <ExternalLink size={12} />
                  </a>
                  <a
                    className="btn btn-sm"
                    href={`https://www.ebay.nl/sch/i.html?_nkw=${priceSearchTerm}&LH_Complete=1&LH_Sold=1`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    eBay Sold <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              {draft.status === 'owned' ? (
                <div className="form-grid-3" style={{ marginBottom: 12 }}>
                  <label className="field">
                    <span className="field-label">Betaalde prijs (€)</span>
                    <input
                      id="item-price-paid"
                      className="input mono"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.pricePaid}
                      onChange={(e) => setDraft({ ...draft, pricePaid: e.target.value })}
                      placeholder="bv. 35.00"
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Aankoopdatum</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.purchaseDate}
                      onChange={(e) => setDraft({ ...draft, purchaseDate: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Gekocht via / Bron</span>
                    <input
                      className="input"
                      value={draft.purchaseSource}
                      onChange={(e) => setDraft({ ...draft, purchaseSource: e.target.value })}
                      placeholder="bv. Vinted, 2dehands, Rommelmarkt"
                    />
                  </label>
                </div>
              ) : (
                <div className="form-grid" style={{ marginBottom: 12 }}>
                  <label className="field">
                    <span className="field-label">Max. budget / streefprijs (€)</span>
                    <input
                      className="input mono"
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.targetMaxPrice}
                      onChange={(e) => setDraft({ ...draft, targetMaxPrice: e.target.value })}
                      placeholder="bv. 50.00"
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Wishlist prioriteit</span>
                    <select
                      className="select"
                      value={draft.wishlistPriority}
                      onChange={(e) =>
                        setDraft({ ...draft, wishlistPriority: Number(e.target.value) as 1 | 2 | 3 })
                      }
                    >
                      <option value={1}>Hoog (Grail / Eerst gezocht)</option>
                      <option value={2}>Normaal</option>
                      <option value={3}>Laag (Ooit meepakken)</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="form-grid-3">
                <label className="field">
                  <span className="field-label">Richtprijs Loose (€)</span>
                  <input
                    className="input mono"
                    type="number"
                    step="0.01"
                    min="0"
                    value={draft.estimatedLoose}
                    onChange={(e) => setDraft({ ...draft, estimatedLoose: e.target.value })}
                    placeholder="bv. 28.00"
                  />
                </label>
                <label className="field">
                  <span className="field-label">Richtprijs CIB (€)</span>
                  <input
                    className="input mono"
                    type="number"
                    step="0.01"
                    min="0"
                    value={draft.estimatedCib}
                    onChange={(e) => setDraft({ ...draft, estimatedCib: e.target.value })}
                    placeholder="bv. 62.00"
                  />
                </label>
                <label className="field">
                  <span className="field-label">Richtprijs Nieuw/Sealed (€)</span>
                  <input
                    className="input mono"
                    type="number"
                    step="0.01"
                    min="0"
                    value={draft.estimatedNew}
                    onChange={(e) => setDraft({ ...draft, estimatedNew: e.target.value })}
                    placeholder="bv. 180.00"
                  />
                </label>
              </div>
            </div>

            <label className="field">
              <span className="field-label">Notities</span>
              <textarea
                className="textarea"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Opmerkingen over staat, barstje in jewel case, krassen op disc, welke versie handleiding je zoekt..."
              />
            </label>
          </div>

          <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {draft.id && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDelete}
                  disabled={busy}
                >
                  <Trash2 size={14} /> Verwijderen
                </button>
              )}
              {draft.id && draft.status === 'owned' && (
                <button
                  id="item-duplicate-btn"
                  type="button"
                  className="btn"
                  onClick={handleDuplicateCopy}
                  disabled={busy}
                  title="Maak direct een extra exemplaar van deze game (bv. Playable, Sealed of Frankenstein-donor)"
                >
                  <Copy size={14} /> Extra exemplaar
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn" onClick={onClose}>
                Annuleren
              </button>
              <button id="item-save-btn" type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Opslaan...' : draft.id ? 'Wijzigingen opslaan' : 'Toevoegen'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(code) => {
            setScannerOpen(false);
            setDraft((prev) => ({ ...prev, barcode: code }));
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
