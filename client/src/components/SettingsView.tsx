import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../api';
import {
  LANGUAGE_LABELS,
  type BackupPayload,
  type IntegrationSettings,
  type InviteRecord,
  type LanguageCode,
  type Platform,
  type PlatformFamily,
  type PreservationSyncStatus,
  type UserProfile,
} from '@shared/types';
import {
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';

interface SettingsViewProps {
  user: UserProfile;
  platforms: Platform[];
  onUserUpdated: (user: UserProfile) => void;
  onDataChanged: () => void;
}

export function SettingsView({
  user,
  platforms,
  onUserUpdated,
  onDataChanged,
}: SettingsViewProps) {
  const [tab, setTab] = useState<'backup' | 'databases' | 'profile' | 'platforms' | 'admin'>('backup');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Preservation DB state
  const [presStatuses, setPresStatuses] = useState<PreservationSyncStatus[]>([]);
  const [presTotal, setPresTotal] = useState(0);
  const [syncingKey, setSyncingKey] = useState<string | null>(null);

  // Backup state
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [csvText, setCsvText] = useState('');

  // Profile state
  const [displayName, setDisplayName] = useState(user.displayName);
  const [defaultLang, setDefaultLang] = useState<LanguageCode>(user.defaultPuristLanguage);
  const [currency, setCurrency] = useState(user.defaultCurrency);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Custom platform state
  const [platName, setPlatName] = useState('');
  const [platShort, setPlatShort] = useState('');
  const [platFamily, setPlatFamily] = useState<PlatformFamily>('sega-xbox-other');
  const [platManufacturer, setPlatManufacturer] = useState('');

  // Admin state
  const [users, setUsers] = useState<
    Array<UserProfile & { ownedCount: number; wishlistCount: number }>
  >([]);
  const [invites, setInvites] = useState<InviteRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationSettings | null>(null);
  const [newUsername, setNewUsername] = useState('');
  const [newUserDisplay, setNewUserDisplay] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [igdbId, setIgdbId] = useState('');
  const [igdbSecret, setIgdbSecret] = useState('');
  const [pcToken, setPcToken] = useState('');

  useEffect(() => {
    if (tab === 'admin' && user.role === 'admin') {
      loadAdminData();
    } else if (tab === 'databases') {
      loadPreservationStatus();
    }
  }, [tab, user.role]);

  async function loadPreservationStatus() {
    try {
      const res = await api.getPreservationStatus();
      setPresStatuses(res.statuses);
      setPresTotal(res.totalEntries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon database-status niet laden.');
    }
  }

  async function handleSyncPreservation(
    key: string,
    payload: { platformIds?: string[]; preset?: 'primary' | 'all' }
  ) {
    setSyncingKey(key);
    setError('');
    setNotice('');
    try {
      const res = await api.syncPreservation(payload);
      setPresStatuses(res.statuses);
      setPresTotal(res.totalEntries);
      const countNew = res.synced.reduce((s, r) => s + r.entryCount, 0);
      showOk(
        `Sync voltooid (${res.synced.length} platform(s), ${countNew.toLocaleString('nl-BE')} releases geïndexeerd).${
          res.failed.length > 0 ? ` ${res.failed.length} mislukt.` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync mislukt.');
    } finally {
      setSyncingKey(null);
    }
  }

  async function loadAdminData() {
    try {
      const [uRes, iRes, intRes] = await Promise.all([
        api.getAdminUsers(),
        api.getInvites(),
        api.getIntegrations(),
      ]);
      setUsers(uRes.users);
      setInvites(iRes.invites);
      setIntegrations(intRes);
      setIgdbId(intRes.igdbClientId);
      setIgdbSecret(intRes.igdbClientSecretConfigured ? '••••••••' : '');
      setPcToken(intRes.priceChartingTokenConfigured ? '••••••••' : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon beheergegevens niet laden.');
    }
  }

  function showOk(msg: string) {
    setError('');
    setNotice(msg);
  }

  async function handleBackupUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (
        importMode === 'replace' &&
        !window.confirm(
          'Let op: "Volledig vervangen" wist eerst je huidige collectie en wishlist en zet daarna de backup terug. Doorgaan?'
        )
      ) {
        return;
      }
      const res = await api.importBackup(parsed, importMode);
      showOk(
        `Backup hersteld (${res.mode}): ${res.importedCount} items geïmporteerd${
          res.skippedCount ? `, ${res.skippedCount} overgeslagen` : ''
        }.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon JSON backup niet importeren.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleCsvImport(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await api.importPricesCsv(csvText);
      showOk(
        `Richtprijzen bijgewerkt voor ${res.updatedItems} item(s) (${res.unmatchedRows} niet-gematchte rijen).`
      );
      setCsvText('');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import mislukt.');
    }
  }

  async function handleCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvText(await file.text());
    e.target.value = '';
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api.updateProfile({
        displayName,
        defaultPuristLanguage: defaultLang,
        defaultCurrency: currency,
      });
      onUserUpdated(res.user);
      showOk('Profielinstellingen opgeslagen.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opslaan mislukt.');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      showOk('Wachtwoord succesvol gewijzigd.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wachtwoord wijzigen mislukt.');
    }
  }

  async function handleAddPlatform(e: FormEvent) {
    e.preventDefault();
    try {
      await api.createPlatform({
        name: platName,
        shortName: platShort || platName,
        family: platFamily,
        manufacturer: platManufacturer,
      });
      setPlatName('');
      setPlatShort('');
      setPlatManufacturer('');
      showOk('Nieuw platform toegevoegd!');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon platform niet toevoegen.');
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      await api.createAdminUser({
        username: newUsername,
        displayName: newUserDisplay || newUsername,
        password: newUserPassword,
        role: newUserRole,
      });
      setNewUsername('');
      setNewUserDisplay('');
      setNewUserPassword('');
      showOk('Nieuwe gebruiker aangemaakt.');
      loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aanmaken mislukt.');
    }
  }

  async function handleCreateInvite() {
    try {
      await api.createInvite(7);
      showOk('Nieuwe uitnodigingslink aangemaakt (7 dagen geldig).');
      loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kon uitnodiging niet maken.');
    }
  }

  async function handleSaveIntegrations(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api.saveIntegrations({
        igdbClientId: igdbId,
        igdbClientSecret: igdbSecret,
        priceChartingToken: pcToken,
      });
      setIntegrations(res);
      showOk('API-koppelingen opgeslagen.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opslaan mislukt.');
    }
  }

  function copyInviteLink(token: string) {
    const url = `${window.location.origin}/?invite=${token}`;
    navigator.clipboard?.writeText(url);
    showOk(`Uitnodigingslink gekopieerd: ${url}`);
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h1 className="page-title">Backup & Instellingen</h1>
          <p className="page-subtitle">
            Exporteer lokale JSON-backups van je collectie, importeer richtprijzen via CSV en beheer gebruikers.
          </p>
        </div>
      </div>

      <div className="toolbar">
        <div className="segmented">
          <button
            type="button"
            className={tab === 'backup' ? 'active' : ''}
            onClick={() => setTab('backup')}
          >
            JSON Backup & CSV
          </button>
          <button
            type="button"
            className={tab === 'databases' ? 'active' : ''}
            onClick={() => setTab('databases')}
          >
            <Database size={13} /> Redump / No-Intro DB
          </button>
          <button
            type="button"
            className={tab === 'profile' ? 'active' : ''}
            onClick={() => setTab('profile')}
          >
            Profiel & Voorkeuren
          </button>
          <button
            type="button"
            className={tab === 'platforms' ? 'active' : ''}
            onClick={() => setTab('platforms')}
          >
            Platforms
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              className={tab === 'admin' ? 'active' : ''}
              onClick={() => setTab('admin')}
            >
              <Shield size={13} /> Beheer (Admin)
            </button>
          )}
        </div>
      </div>

      {notice && <div className="alert alert-ok" style={{ marginBottom: 16 }}>{notice}</div>}
      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}

      {tab === 'databases' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="panel">
            <div className="panel-header" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 className="panel-title">Redump &amp; No-Intro Preservatie Databases</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Synchroniseer gratis de openbare Redump/No-Intro DAT-bestanden (via libretro-database) naar je lokale SQLite-database. Zo check je vóór aankoop direct per Product ID of een disc/cartridge <strong>Multi-5 / Multi-3 / Single-lang</strong> is, hoeveel discs erbij horen en of er bekende demo/bonus-discs bestaan.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={syncingKey !== null}
                  onClick={() => handleSyncPreservation('primary', { preset: 'primary' })}
                >
                  <RefreshCw size={14} />{' '}
                  {syncingKey === 'primary'
                    ? 'Bezig met syncen...'
                    : 'Sync PlayStation & Nintendo Home'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={syncingKey !== null}
                  onClick={() => handleSyncPreservation('all', { preset: 'all' })}
                >
                  <RefreshCw size={14} />{' '}
                  {syncingKey === 'all' ? 'Alles syncen...' : 'Sync alle platforms'}
                </button>
              </div>
            </div>

            <div style={{ marginBottom: 12, fontSize: 13 }}>
              Totaal lokaal geïndexeerd:{' '}
              <strong className="mono">{presTotal.toLocaleString('nl-BE')}</strong> releases
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Platform</th>
                    <th>Bron</th>
                    <th>Geïndexeerde releases</th>
                    <th>Laatste sync</th>
                    <th>Actie</th>
                  </tr>
                </thead>
                <tbody>
                  {presStatuses.map((st) => (
                    <tr key={st.platformId} style={{ cursor: 'default' }}>
                      <td>
                        <strong>{st.platformName}</strong>{' '}
                        <span className="mono" style={{ color: 'var(--text-muted)' }}>
                          ({st.platformId})
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-neutral">{st.source}</span>
                      </td>
                      <td className="mono">
                        {st.entryCount > 0 ? (
                          <span className="text-ok" style={{ fontWeight: 700 }}>
                            {st.entryCount.toLocaleString('nl-BE')}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {st.syncedAt ? st.syncedAt.slice(0, 16).replace('T', ' ') : 'Nog niet gesynct'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={syncingKey !== null}
                          onClick={() =>
                            handleSyncPreservation(st.platformId, {
                              platformIds: [st.platformId],
                            })
                          }
                        >
                          <RefreshCw size={12} />{' '}
                          {syncingKey === st.platformId ? 'Sync...' : 'Sync'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="panel-title">Lokale JSON-backup (Per gebruiker)</h2>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Download een volledig leesbaar JSON-bestand met jouw collectie, componenten, talen, aankoopprijzen en wishlist voor lokale opslag of migratie.
            </p>
            <div>
              <a
                id="download-json-backup"
                href="/api/backup/export"
                className="btn btn-primary"
                download
              >
                <Download size={15} /> Download JSON Backup
              </a>
            </div>

            <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', width: '100%' }} />

            <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>JSON Backup terugzetten</h3>
            <div className="field">
              <span className="field-label">Herstelmodus</span>
              <select
                className="select"
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
              >
                <option value="merge">Samenvoegen (voeg items toe naast bestaande)</option>
                <option value="replace">Volledig vervangen (wis huidige lijst eerst)</option>
              </select>
            </div>
            <div>
              <label className="btn">
                <Upload size={14} /> Kies JSON-bestand om te importeren
                <input
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={handleBackupUpload}
                />
              </label>
            </div>
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileSpreadsheet size={18} style={{ color: 'var(--accent)' }} />
              <h2 className="panel-title">Richtprijzen batch-update (CSV)</h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Importeer een CSV-export (bv. van PriceCharting of je eigen spreadsheet) met kolommen{' '}
              <span className="mono">product_id</span> of <span className="mono">title</span> en{' '}
              <span className="mono">loose-price, cib-price, new-price</span>.
            </p>
            <form onSubmit={handleCsvImport} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="btn btn-sm" style={{ alignSelf: 'flex-start' }}>
                <Upload size={13} /> Laad CSV-bestand
                <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleCsvFile} />
              </label>
              <textarea
                className="textarea mono"
                style={{ minHeight: 115, fontSize: 12 }}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'product_id,title,loose-price,cib-price,new-price\nSLES-03936,Digimon World 2003,30.00,65.00,190.00'}
              />
              <button type="submit" className="btn btn-primary" disabled={!csvText.trim()}>
                Richtprijzen bijwerken
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
          <form className="panel" onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="panel-title">Jouw collector-voorkeuren</h2>
            <label className="field">
              <span className="field-label">Weergavenaam</span>
              <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Standaard Purist-doeltaal</span>
              <select
                className="select"
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value as LanguageCode)}
              >
                {(['EN', 'NL', 'FR', 'DE', 'ES', 'IT', 'JP'] as LanguageCode[]).map((c) => (
                  <option key={c} value={c}>
                    {LANGUAGE_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Valuta</span>
              <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="EUR">Euro (€)</option>
                <option value="USD">US Dollar ($)</option>
                <option value="GBP">Brits Pond (£)</option>
              </select>
            </label>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              Voorkeuren opslaan
            </button>
          </form>

          <form className="panel" onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={17} />
              <h2 className="panel-title">Wachtwoord wijzigen</h2>
            </div>
            <label className="field">
              <span className="field-label">Huidig wachtwoord</span>
              <input
                className="input"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Nieuw wachtwoord (min. 6 tekens)</span>
              <input
                className="input"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
              />
            </label>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              Wachtwoord bijwerken
            </button>
          </form>
        </div>
      )}

      {tab === 'platforms' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form className="panel" onSubmit={handleAddPlatform} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="panel-title">Eigen console / platform toevoegen</h2>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Naam *</span>
                <input
                  className="input"
                  value={platName}
                  onChange={(e) => setPlatName(e.target.value)}
                  placeholder="bv. Neo Geo AES"
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Korte naam</span>
                <input
                  className="input"
                  value={platShort}
                  onChange={(e) => setPlatShort(e.target.value)}
                  placeholder="bv. Neo Geo"
                />
              </label>
              <label className="field">
                <span className="field-label">Familie</span>
                <select
                  className="select"
                  value={platFamily}
                  onChange={(e) => setPlatFamily(e.target.value as PlatformFamily)}
                >
                  <option value="playstation">PlayStation</option>
                  <option value="nintendo-home">Nintendo Home</option>
                  <option value="nintendo-handheld">Nintendo Handheld</option>
                  <option value="sega-xbox-other">Sega / Xbox / Overige</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Fabrikant</span>
                <input
                  className="input"
                  value={platManufacturer}
                  onChange={(e) => setPlatManufacturer(e.target.value)}
                  placeholder="bv. SNK"
                />
              </label>
            </div>
            <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
              <Plus size={14} /> Platform toevoegen
            </button>
          </form>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Platform</th>
                  <th>Familie</th>
                  <th>Standaard CIB-componenten</th>
                  <th>Actie</th>
                </tr>
              </thead>
              <tbody>
                {platforms.map((p) => (
                  <tr key={p.id} style={{ cursor: 'default' }}>
                    <td>
                      <strong>{p.name}</strong> <span className="mono" style={{ color: 'var(--text-muted)' }}>({p.shortName})</span>
                    </td>
                    <td>{p.family}</td>
                    <td>
                      <div className="badge-row">
                        {p.defaultComponents.map((c, idx) => (
                          <span key={idx} className="badge badge-neutral">
                            {c.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      {p.isCustom ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            try {
                              await api.deletePlatform(p.id);
                              onDataChanged();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Verwijderen mislukt.');
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Standaard</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admin' && user.role === 'admin' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Users */}
          <div className="panel">
            <h2 className="panel-title" style={{ marginBottom: 12 }}>Gebruikers op deze server</h2>
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Gebruiker</th>
                    <th>Rol</th>
                    <th>Collectie</th>
                    <th>Wishlist</th>
                    <th>Acties</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} style={{ cursor: 'default' }}>
                      <td>
                        <strong>{u.displayName}</strong>{' '}
                        <span className="mono" style={{ color: 'var(--text-muted)' }}>@{u.username}</span>
                      </td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-accent' : 'badge-neutral'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="mono">{u.ownedCount}</td>
                      <td className="mono">{u.wishlistCount}</td>
                      <td>
                        {u.id !== user.id && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={async () => {
                              if (!window.confirm(`Gebruiker @${u.username} en al diens data verwijderen?`)) return;
                              await api.deleteAdminUser(u.id);
                              loadAdminData();
                            }}
                          >
                            <Trash2 size={13} /> Verwijder
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleCreateUser} className="form-grid">
              <label className="field">
                <span className="field-label">Nieuwe gebruikersnaam</span>
                <input
                  className="input"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Weergavenaam</span>
                <input
                  className="input"
                  value={newUserDisplay}
                  onChange={(e) => setNewUserDisplay(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Tijdelijk wachtwoord</span>
                <input
                  className="input"
                  type="password"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </label>
              <label className="field">
                <span className="field-label">Rol</span>
                <select
                  className="select"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'user' | 'admin')}
                >
                  <option value="user">Gebruiker</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <div>
                <button type="submit" className="btn btn-primary">
                  <UserPlus size={14} /> Gebruiker aanmaken
                </button>
              </div>
            </form>
          </div>

          {/* Invite Links */}
          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Uitnodigingslinks</h2>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleCreateInvite}>
                <Plus size={13} /> Nieuwe uitnodigingslink
              </button>
            </div>
            {invites.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
                Nog geen uitnodigingen aangemaakt.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {invites.map((inv) => (
                  <div key={inv.id} className="issue-item">
                    <div>
                      <span className="mono" style={{ fontWeight: 600 }}>{inv.token}</span>{' '}
                      {inv.usedByUsername ? (
                        <span className="badge badge-neutral">Gebruikt door @{inv.usedByUsername}</span>
                      ) : (
                        <span className="badge badge-ok">Actief t/m {inv.expiresAt.slice(0, 10)}</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {!inv.usedBy && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => copyInviteLink(inv.token)}
                        >
                          <Copy size={12} /> Kopieer link
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={async () => {
                          await api.deleteInvite(inv.id);
                          loadAdminData();
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional External API Keys */}
          <form className="panel" onSubmit={handleSaveIntegrations} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="panel-title">Optionele Externe API-koppelingen</h2>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Volledig optioneel — CollectoHub werkt out-of-the-box met de ingebouwde serial-parser, lokale catalogus en Wikipedia cover art. Voeg hieronder optioneel gratis IGDB/Twitch credentials of een PriceCharting token toe voor extra dekking.
            </p>
            <div className="form-grid">
              <label className="field">
                <span className="field-label">IGDB / Twitch Client ID</span>
                <input
                  className="input mono"
                  value={igdbId}
                  onChange={(e) => setIgdbId(e.target.value)}
                  placeholder="Optioneel"
                />
              </label>
              <label className="field">
                <span className="field-label">
                  IGDB / Twitch Client Secret{' '}
                  {integrations?.igdbClientSecretConfigured && <span className="text-ok">(ingesteld)</span>}
                </span>
                <input
                  className="input mono"
                  type="password"
                  value={igdbSecret}
                  onChange={(e) => setIgdbSecret(e.target.value)}
                  placeholder="Optioneel"
                />
              </label>
              <label className="field" style={{ gridColumn: '1 / -1' }}>
                <span className="field-label">
                  PriceCharting API Token{' '}
                  {integrations?.priceChartingTokenConfigured && <span className="text-ok">(ingesteld)</span>}
                </span>
                <input
                  className="input mono"
                  type="password"
                  value={pcToken}
                  onChange={(e) => setPcToken(e.target.value)}
                  placeholder="Optioneel (vereist PriceCharting Legendary abonnement)"
                />
              </label>
            </div>
            <div>
              <button type="submit" className="btn btn-primary">
                API-instellingen opslaan
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
