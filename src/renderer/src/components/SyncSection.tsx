import { useEffect, useState } from 'react';
import { DateTime } from 'luxon';
import type { PublicSettings, SyncStatus } from '../../../shared/types';

export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => {
    void window.api.syncStatus().then(setStatus);
    return window.api.onSyncStatus(setStatus);
  }, []);
  return status;
}

/** Settings → Sync: the same data on the phone and the computer, through Google Drive. */
export function SyncSection({ settings }: { settings: PublicSettings }) {
  const status = useSyncStatus();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [startingOver, setStartingOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clientId, setClientId] = useState(settings.googleClientId ?? '');
  const [clientSecret, setClientSecret] = useState(settings.googleClientSecret ?? '');
  const phone = settings.platform === 'android' || settings.platform === 'web';
  const other = phone ? 'computer' : 'phone';

  const st = status?.state ?? 'off';
  const firstDevice = !status?.lastSync;
  const twice = startingOver || (st === 'needs-password' && firstDevice);
  const site = status?.verificationUrl ?? 'https://www.google.com/device';

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <p className="text-muted">Keeps your calendar, grades and research the same on this {phone ? 'phone' : 'computer'} and your {other}, through an encrypted file in your Google Drive.</p>

      {!settings.googleConfigured || st === 'not-configured' ? (
        <p className="text-warn">Google sign-in isn't set up in this copy of the app. Add a Google client below.</p>
      ) : st === 'off' ? (
        <div className="grid justify-items-start gap-2">
          <button type="button" className="btn-primary" onClick={() => void window.api.syncConnect()}>
            Connect Google Drive
          </button>
          {status?.error && <p className="text-alert">{status.error}</p>}
        </div>
      ) : st === 'expired' ? (
        <div className="grid justify-items-start gap-2">
          <p>Google signed this device out, so sync is paused. Your data is safe here, and changes sync after you reconnect.</p>
          <button type="button" className="btn-primary" onClick={() => void window.api.syncConnect()}>
            Reconnect
          </button>
        </div>
      ) : st === 'connecting' ? (
        status?.userCode ? (
          <div className="grid justify-items-start gap-3">
            <p>
              Go to <span className="font-medium">{site.replace(/^https:\/\/(www\.)?/, '')}</span>, sign in to Google, and enter this code:
            </p>
            <div className="text-3xl font-semibold tracking-widest tabular-nums select-all">{status.userCode}</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  void navigator.clipboard?.writeText(status.userCode ?? '').then(() => setCopied(true), () => undefined);
                  void window.api.openUrl(site);
                }}
              >
                Copy code and open Google
              </button>
              <button type="button" className="btn-quiet" onClick={() => void window.api.syncCancel()}>
                Cancel
              </button>
            </div>
            <p className="text-xs text-muted">{copied ? 'Code copied. ' : ''}Come back here afterwards. If Google says the app isn't verified, choose Advanced and continue: it's your own project.</p>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-muted">
            <span className="spinner" /> Getting a code from Google
          </p>
        )
      ) : st === 'needs-password' || st === 'wrong-password' || startingOver ? (
        <form
          className="grid justify-items-start gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (pw.length < 8 || (twice && pw !== pw2)) return;
            void (startingOver ? window.api.syncStartOver(pw) : window.api.syncSetPassword(pw));
            setPw('');
            setPw2('');
            setStartingOver(false);
          }}
        >
          <p className={st === 'wrong-password' && !startingOver ? 'text-alert' : ''}>
            {startingOver
              ? `Choose a new sync password. Then enter it on your ${other} too, and its data is merged back in.`
              : st === 'wrong-password'
                ? `That isn't the password your ${other} uses. Enter the same one.`
                : firstDevice
                  ? `Choose a sync password of at least 8 characters. It encrypts your data, and you'll enter the same one on your ${other}.`
                  : 'Enter your sync password.'}
          </p>
          <div className="flex w-full flex-wrap gap-2">
            <input type="password" className="input w-52" placeholder="Sync password" aria-label="Sync password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
            {twice && <input type="password" className="input w-52" placeholder="Type it again" aria-label="Type it again" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />}
            <button type="submit" className="btn-primary" disabled={pw.length < 8 || (twice && pw !== pw2)}>
              {startingOver ? 'Start over' : 'Save'}
            </button>
          </div>
          {st === 'wrong-password' && !startingOver && (
            <button type="button" className="link text-xs text-muted" onClick={() => setStartingOver(true)}>
              Forgot it? Start over with a new one
            </button>
          )}
        </form>
      ) : (
        <div className="grid justify-items-start gap-2">
          <p className={st === 'error' ? 'text-alert' : ''}>
            {st === 'syncing' ? 'Syncing…' : st === 'offline' ? "You're offline. Changes sync when you're back." : st === 'error' ? status?.error : `Synced ${status?.lastSync ? DateTime.fromISO(status.lastSync).toRelative() : ''}`}
          </p>
          {status?.account && <p className="text-xs text-muted">{status.account}</p>}
          <div className="mt-1 flex gap-2">
            <button type="button" className="btn" onClick={() => void window.api.syncNow()} disabled={st === 'syncing'}>
              Sync now
            </button>
            <button
              type="button"
              className="btn-quiet"
              onClick={() => {
                if (confirm(`Stop syncing this device? Your data stays here and on your ${other}.`)) void window.api.syncDisconnect();
              }}
            >
              Disconnect
            </button>
          </div>
        </div>
      )}

      <details open={!settings.googleConfigured || undefined}>
        <summary className="text-xs text-muted">Google client</summary>
        <div className="mt-2 grid justify-items-start gap-2">
          <p className="text-xs text-muted">{settings.googleBuiltIn ? 'One is built into this app. Anything you save here is used instead.' : 'Create an OAuth client of type “TVs and Limited Input devices” in Google Cloud and paste its details.'}</p>
          <input className="input" placeholder="Client ID" aria-label="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} spellCheck={false} />
          <input className="input" type="password" placeholder="Client secret" aria-label="Client secret" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} spellCheck={false} autoComplete="off" />
          <button type="button" className="btn" onClick={() => void window.api.updateSettings({ googleClientId: clientId.trim(), googleClientSecret: clientSecret.trim() })}>
            Save
          </button>
        </div>
      </details>
    </div>
  );
}
