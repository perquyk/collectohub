import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { LanguageCode, UserProfile } from '@shared/types';
import { LANGUAGE_LABELS } from '@shared/types';
import { KeyRound, ShieldCheck, UserPlus } from 'lucide-react';

interface AuthScreenProps {
  needsSetup: boolean;
  initialInviteToken?: string;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthScreen({
  needsSetup,
  initialInviteToken = '',
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(
    initialInviteToken ? 'register' : 'login'
  );
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [inviteToken, setInviteToken] = useState(initialInviteToken);
  const [defaultPuristLanguage, setDefaultPuristLanguage] = useState<LanguageCode>('EN');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (needsSetup) {
        const res = await api.setupAdmin({
          username,
          displayName: displayName || username,
          password,
          defaultPuristLanguage,
        });
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await api.registerWithInvite({
          inviteToken,
          username,
          displayName: displayName || username,
          password,
        });
        onAuthenticated(res.user);
      } else {
        const res = await api.login(username, password);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aanmelden mislukt.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand" style={{ borderBottom: 'none', padding: 0, marginBottom: 4 }}>
          <div className="brand-mark">CH</div>
          <div>
            <div className="brand-title">CollectoHub</div>
            <div className="brand-sub">Retro Game Archive & Purist Tracker</div>
          </div>
        </div>

        {needsSetup ? (
          <>
            <div>
              <h1 className="modal-title" style={{ marginBottom: 4 }}>
                Eerste keer opstarten
              </h1>
              <p className="page-subtitle" style={{ margin: 0 }}>
                Maak het eerste account aan. Dit account krijgt automatisch <strong>Admin</strong>-rechten
                om later extra gebruikers of uitnodigingslinks toe te voegen.
              </p>
            </div>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label className="field">
                <span className="field-label">Gebruikersnaam</span>
                <input
                  id="setup-username"
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="bv. pieter"
                  autoFocus
                  required
                />
              </label>
              <label className="field">
                <span className="field-label">Weergavenaam</span>
                <input
                  id="setup-display-name"
                  className="input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="bv. Pieter"
                />
              </label>
              <label className="field">
                <span className="field-label">Wachtwoord (min. 6 tekens)</span>
                <input
                  id="setup-password"
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </label>
              <label className="field">
                <span className="field-label">Standaard Purist-doeltaal</span>
                <select
                  id="setup-purist-lang"
                  className="select"
                  value={defaultPuristLanguage}
                  onChange={(e) => setDefaultPuristLanguage(e.target.value as LanguageCode)}
                >
                  {(['EN', 'NL', 'FR', 'DE', 'JP'] as LanguageCode[]).map((code) => (
                    <option key={code} value={code}>
                      {LANGUAGE_LABELS[code]}
                    </option>
                  ))}
                </select>
                <span className="field-hint">
                  Standaard gebruikt voor nieuwe games om aan te geven of cover & handleiding aan je purist-doel voldoen.
                </span>
              </label>

              {error && <div className="alert alert-danger">{error}</div>}

              <button id="setup-submit-btn" className="btn btn-primary" type="submit" disabled={busy}>
                <ShieldCheck size={16} />
                {busy ? 'Account aanmaken...' : 'Admin-account aanmaken & starten'}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="segmented" style={{ width: '100%' }}>
              <button
                type="button"
                className={mode === 'login' ? 'active' : ''}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
              >
                <KeyRound size={14} /> Inloggen
              </button>
              <button
                type="button"
                className={mode === 'register' ? 'active' : ''}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
              >
                <UserPlus size={14} /> Met uitnodiging
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {mode === 'register' && (
                <label className="field">
                  <span className="field-label">Uitnodigingscode</span>
                  <input
                    id="register-invite"
                    className="input mono"
                    value={inviteToken}
                    onChange={(e) => setInviteToken(e.target.value)}
                    placeholder="Plak code uit je uitnodigingslink"
                    required
                  />
                </label>
              )}

              <label className="field">
                <span className="field-label">Gebruikersnaam</span>
                <input
                  id="auth-username"
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                  required
                />
              </label>

              {mode === 'register' && (
                <label className="field">
                  <span className="field-label">Weergavenaam</span>
                  <input
                    id="register-display-name"
                    className="input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Optioneel"
                  />
                </label>
              )}

              <label className="field">
                <span className="field-label">Wachtwoord</span>
                <input
                  id="auth-password"
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>

              {error && <div className="alert alert-danger">{error}</div>}

              <button id="auth-submit-btn" className="btn btn-primary" type="submit" disabled={busy}>
                {busy
                  ? 'Even geduld...'
                  : mode === 'register'
                  ? 'Account aanmaken'
                  : 'Inloggen'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
