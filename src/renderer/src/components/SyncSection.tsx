import { useEffect, useState } from 'react';
import { DateTime } from 'luxon';
import type { PublicSettings, SyncStatus } from '../../../shared/types';

/** Settings → Sync with your phone / computer (Google Drive). */
export function SyncSection({ settings }: { settings: PublicSettings }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [startingOver, setStartingOver] = useState(false);
  const [clientId, setClientId] = useState(settings.googleClientId ?? '');
  const [clientSecret, setClientSecret] = useState(settings.googleClientSecret ?? '');
  const [showAdvanced, setShowAdvanced] = useState(!settings.googleConfigured);
  const phone = settings.platform === 'android' || settings.platform === 'web';
  const other = phone ? 'computer' : 'phone';

  useEffect(() => {
    void window.api.syncStatus().then(setStatus);
    return window.api.onSyncStatus(setStatus);
  }, []);

  const st = status?.state ?? 'off';
  const firstDevice = !status?.lastSync;

  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">{phone ? '💻 Sync with your computer' : '📱 Sync with your phone'}</h3>
      <p className="text-slate-600 dark:text-slate-300">
        Keeps events, deadlines and grades the same on your {phone ? 'computer' : 'phone'} and here, through an encrypted file in your own Google Drive (only this app can read it; it's called say-it-schedule-it.sync — don't delete it). Changes show up within a couple of minutes.
      </p>

      {!settings.googleConfigured || st === 'not-configured' ? (
        <p className="badge-check">Google sign-in isn't set up in this copy of the app yet. Follow "Set up Google Drive sync" in the README, or paste your own client below.</p>
      ) : st === 'off' ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" onClick={() => void window.api.syncConnect()}>
            Connect Google Drive
          </button>
          {status?.error && <span className="text-xs text-red-600">{status.error}</span>}
        </div>
      ) : st === 'connecting' ? (
        <div className="grid gap-2 rounded-lg bg-indigo-50 p-3 dark:bg-indigo-500/10">
          {status?.userCode ? (
            <>
              <p>
                On any device, go to <b>{status.verificationUrl}</b>, sign in with your Google account, and enter this code:
              </p>
              <div className="select-all text-center font-mono text-3xl font-bold tracking-widest">{status.userCode}</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary" onClick={() => void window.api.openUrl(status.verificationUrl ?? 'https://www.google.com/device')}>
                  Open {status.verificationUrl?.replace(/^https:\/\/(www\.)?/, '')}
                </button>
                <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(status.userCode ?? '')}>
                  Copy code
                </button>
                <button type="button" className="btn" onClick={() => void window.api.syncCancel()}>
                  Cancel
                </button>
              </div>
              <p className="text-xs text-slate-500">If Google says the app isn't verified, click Advanced → Go to the app. It's your own Google project. This page updates by itself once you approve.</p>
            </>
          ) : (
            <p>Getting a code from Google…</p>
          )}
        </div>
      ) : st === 'needs-password' || st === 'wrong-password' || startingOver ? (
        <div className="grid gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
          {st === 'wrong-password' && !startingOver ? (
            <p className="text-red-600">⚠ That password doesn't match the one used on your {other}. Enter the same sync password.</p>
          ) : startingOver ? (
            <p>Choose a new sync password. The copy in Drive is replaced by this device's data; then enter the new password on your {other} and its data is merged back in.</p>
          ) : (
            <p>
              {firstDevice ? 'Choose a sync password (at least 8 characters).' : 'Enter your sync password.'} Your data is encrypted with it before it leaves this device. Use the <b>same password</b> on your {other}. It's saved on each device, so you only type it once.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <input type="password" className="input w-56" placeholder="Sync password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
            {(startingOver || (st === 'needs-password' && firstDevice)) && <input type="password" className="input w-56" placeholder="Type it again" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />}
            <button
              type="button"
              className="btn-primary"
              disabled={pw.length < 8 || ((startingOver || (st === 'needs-password' && firstDevice)) && pw !== pw2)}
              onClick={() => {
                void (startingOver ? window.api.syncStartOver(pw) : window.api.syncSetPassword(pw));
                setPw('');
                setPw2('');
                setStartingOver(false);
              }}
            >
              {startingOver ? 'Start over' : 'Save'}
            </button>
          </div>
          {st === 'wrong-password' && !startingOver && (
            <button type="button" className="link w-fit text-xs" onClick={() => setStartingOver(true)}>
              Forgot it? Start over with a new password
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className={st === 'error' ? 'text-red-600' : st === 'offline' ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
            {st === 'syncing' ? '⟳ Syncing…' : st === 'offline' ? '⚠ Offline - will sync when you reconnect' : st === 'error' ? `⚠ ${status?.error}` : `✓ Synced ${status?.lastSync ? DateTime.fromISO(status.lastSync).toRelative() : ''}`}
          </span>
          {status?.account && <span className="text-xs text-slate-500">({status.account})</span>}
          <span className="ml-auto flex gap-2">
            <button type="button" className="btn" onClick={() => void window.api.syncNow()} disabled={st === 'syncing'}>
              Sync now
            </button>
            <button
              type="button"
              className="btn text-red-600"
              onClick={() => {
                if (confirm(`Stop syncing this device? Your data stays here and on your ${other}.`)) void window.api.syncDisconnect();
              }}
            >
              Disconnect
            </button>
          </span>
        </div>
      )}

      {(
        <div>
          <button type="button" className="link text-xs" onClick={() => setShowAdvanced((s) => !s)}>
            {showAdvanced ? '▾' : '▸'} Google client {settings.googleBuiltIn ? '(built into this copy)' : ''}
          </button>
          {showAdvanced && (
            <div className="mt-2 grid gap-2">
              <p className="text-xs text-slate-500">Only needed if this copy doesn't have one built in, or the built-in one doesn't work (a client saved here is used instead). Create an OAuth client of type "TVs and Limited Input devices" in your Google Cloud project, then paste its ID and secret.</p>
              <input className="input" placeholder="Client ID (….apps.googleusercontent.com)" value={clientId} onChange={(e) => setClientId(e.target.value)} spellCheck={false} />
              <input className="input" placeholder="Client secret" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} spellCheck={false} />
              <div>
                <button type="button" className="btn" onClick={() => void window.api.updateSettings({ googleClientId: clientId.trim(), googleClientSecret: clientSecret.trim() })}>
                  Save Google client
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
