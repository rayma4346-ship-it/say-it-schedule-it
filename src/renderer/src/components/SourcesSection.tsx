import { useState } from 'react';
import { DateTime } from 'luxon';
import { RefreshCw } from 'lucide-react';
import type { NotionDatabaseInfo, PublicSettings } from '../../../shared/types';

/** Settings → Calendars: Brightspace (or any calendar link) and Notion. */
export function SourcesSection({ settings }: { settings: PublicSettings }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('Brightspace');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [token, setToken] = useState('');
  const [dbs, setDbs] = useState<NotionDatabaseInfo[] | null>(null);
  const sources = settings.sources;

  if (settings.platform === 'android' || settings.platform === 'web') return <p className="text-muted">Connect Brightspace and Notion in the computer app. Their due dates reach this phone through sync.</p>;

  const run = async (key: string, fn: () => Promise<{ ok: boolean; text: string } | null>) => {
    setBusy(key);
    setMsg(null);
    try {
      setMsg(await fn());
    } finally {
      setBusy(null);
    }
  };
  const loadDbs = () =>
    run('dbs', async () => {
      const r = await window.api.listNotionDatabases();
      if (!r.ok) return { ok: false, text: r.error ?? "Couldn't load your databases." };
      setDbs(r.databases);
      return r.databases.length ? null : { ok: false, text: 'No databases shared yet. In Notion, open the database, choose ••• then Connections, add your integration, and try again.' };
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <p className="text-muted">Due dates from these are added by themselves, checked every hour. Your own changes to them are kept.</p>

      {sources.length > 0 && (
        <ul className="grid gap-2">
          {sources.map((s) => (
            <li key={s.id} className="flex items-center gap-1">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                <span className={`block text-xs ${s.lastError ? 'text-alert' : 'text-muted'}`}>{s.lastError ?? (s.lastSync ? `${s.lastCount ?? 0} items, checked ${DateTime.fromISO(s.lastSync).toRelative()}` : 'Not checked yet')}</span>
              </span>
              <button type="button" className="icon-btn" aria-label={`Check ${s.name} now`} title="Check now" disabled={!!busy} onClick={() => void run(`sync-${s.id}`, async () => { const r = await window.api.syncSources(s.id); return { ok: r.ok, text: r.message }; })}>
                <RefreshCw size={15} className={busy === `sync-${s.id}` ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                className="btn-quiet"
                disabled={!!busy}
                onClick={() => {
                  if (confirm(`Disconnect ${s.name}? Its items will be removed from your calendar.`)) void run(`rm-${s.id}`, async () => (await window.api.removeSource(s.id), { ok: true, text: `Disconnected ${s.name}.` }));
                }}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className={msg.ok ? 'text-good' : 'text-alert'}>{msg.text}</p>}

      <section className="grid gap-2">
        <h3 className="font-medium">Brightspace or another calendar link</h3>
        <p className="text-muted">In Brightspace, open Calendar, choose Subscribe, pick “All courses” and copy the link.</p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!url.trim() || !name.trim() || busy) return;
            void run('add', async () => {
              const r = await window.api.addIcsSource(name, url);
              if (r.ok) setUrl('');
              return r.ok ? { ok: true, text: `Connected. ${r.message}` } : { ok: false, text: r.error ?? "Couldn't connect." };
            });
          }}
        >
          <input className="input w-32" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Calendar name" />
          <input className="input w-auto min-w-40 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste the link" aria-label="Calendar link" spellCheck={false} />
          <button type="submit" className="btn" disabled={!url.trim() || !name.trim() || !!busy}>
            {busy === 'add' ? <span className="spinner" /> : 'Connect'}
          </button>
        </form>
        <p className="text-xs text-muted">Google Calendar, Outlook and Canvas calendar links (.ics) work too.</p>
      </section>

      <section className="grid justify-items-start gap-2">
        <h3 className="font-medium">Notion</h3>
        {!settings.hasNotionToken ? (
          <>
            <ol className="ml-4 list-decimal space-y-0.5 text-muted">
              <li>At notion.so/profile/integrations, create an internal integration and copy its secret.</li>
              <li>In Notion, open your assignments database, choose ••• then Connections, and add the integration.</li>
            </ol>
            <form
              className="flex w-full gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!token.trim() || busy) return;
                void run('token', async () => {
                  const r = await window.api.setNotionToken(token);
                  if (!r.ok) return { ok: false, text: r.error ?? "Couldn't connect to Notion." };
                  setToken('');
                  await loadDbs();
                  return null;
                });
              }}
            >
              <input type="password" className="input" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the secret (ntn_…)" aria-label="Notion integration secret" autoComplete="off" spellCheck={false} />
              <button type="submit" className="btn" disabled={!token.trim() || !!busy}>
                {busy === 'token' ? <span className="spinner" /> : 'Connect'}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="flex gap-2">
              <button type="button" className="btn" disabled={!!busy} onClick={() => void loadDbs()}>
                {busy === 'dbs' ? <span className="spinner" /> : dbs ? 'Refresh list' : 'Choose databases'}
              </button>
              <button
                type="button"
                className="btn-quiet"
                disabled={!!busy}
                onClick={() => {
                  if (confirm('Disconnect Notion? Items from Notion will be removed from your calendar.')) void run('rmtoken', async () => (await window.api.clearNotionToken(), setDbs(null), { ok: true, text: 'Notion disconnected.' }));
                }}
              >
                Disconnect
              </button>
            </div>
            {dbs && (
              <ul className="grid w-full gap-1">
                {dbs.map((d) => {
                  const connected = sources.some((s) => s.notionDatabaseId === d.id);
                  return (
                    <li key={d.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{d.title}</span>
                        <span className="block text-xs text-muted">{d.dateProperty ? `Uses the “${d.dateProperty}” date` : 'Has no date column'}</span>
                      </span>
                      {connected ? (
                        <span className="text-xs text-muted">Connected</span>
                      ) : (
                        <button
                          type="button"
                          className="btn-quiet"
                          disabled={!d.dateProperty || !!busy}
                          onClick={() =>
                            void run(`db-${d.id}`, async () => {
                              const r = await window.api.addNotionSource(d.id, d.title);
                              return r.ok ? { ok: true, text: `Connected. ${r.message}` } : { ok: false, text: r.error ?? "Couldn't connect." };
                            })
                          }
                        >
                          {busy === `db-${d.id}` ? <span className="spinner" /> : 'Connect'}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
