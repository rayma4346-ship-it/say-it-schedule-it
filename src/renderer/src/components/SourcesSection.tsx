import { useState } from 'react';
import { DateTime } from 'luxon';
import type { NotionDatabaseInfo, PublicSettings } from '../../../shared/types';

/** Settings → Connected calendars: Brightspace (or any calendar link) and Notion. */
export function SourcesSection({ settings }: { settings: PublicSettings }) {
  const [name, setName] = useState('Brightspace');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [token, setToken] = useState('');
  const [dbs, setDbs] = useState<NotionDatabaseInfo[] | null>(null);
  const sources = settings.sources;

  const run = async (key: string, fn: () => Promise<{ ok: boolean; text: string } | null>) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      if (r) setMsg(r);
    } finally {
      setBusy(null);
    }
  };

  const loadDbs = () =>
    run('dbs', async () => {
      const r = await window.api.listNotionDatabases();
      if (!r.ok) return { ok: false, text: r.error ?? 'Could not load databases.' };
      setDbs(r.databases);
      return r.databases.length ? null : { ok: false, text: 'No databases shared with your integration yet. In Notion, open the database → ••• → Connections → add your integration, then try again.' };
    });

  return (
    <section className="grid gap-3">
      <h3 className="font-semibold">Connected calendars</h3>
      <p className="text-slate-600 dark:text-slate-300">
        Due dates from these are added automatically (checked when the app starts and every hour) with AI priorities, and you get a notification listing what's new. Edit or delete synced items like any other; your changes are kept.
      </p>

      {sources.length > 0 && (
        <ul className="grid gap-1.5">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">
              <span aria-hidden>{s.type === 'notion' ? '📓' : '🎓'}</span>
              <span className="font-medium">{s.name}</span>
              <span className={`text-xs ${s.lastError ? 'text-red-600' : 'text-slate-500'}`}>
                {s.lastError ? `⚠ ${s.lastError}` : s.lastSync ? `synced ${DateTime.fromISO(s.lastSync).toRelative()} · ${s.lastCount ?? 0} item${s.lastCount === 1 ? '' : 's'}` : 'not synced yet'}
              </span>
              <span className="ml-auto flex gap-1">
                <button type="button" className="btn py-0.5 text-xs" disabled={!!busy} onClick={() => run(`sync-${s.id}`, async () => { const r = await window.api.syncSources(s.id); return { ok: r.ok, text: r.message }; })}>
                  {busy === `sync-${s.id}` ? 'Syncing…' : 'Sync now'}
                </button>
                <button
                  type="button"
                  className="btn py-0.5 text-xs text-red-600"
                  disabled={!!busy}
                  onClick={() => {
                    if (confirm(`Disconnect "${s.name}"? Its items will be removed from your calendar.`)) void run(`rm-${s.id}`, async () => { await window.api.removeSource(s.id); return { ok: true, text: `Disconnected ${s.name}.` }; });
                  }}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
        <div className="font-medium">🎓 Brightspace (or any calendar link)</div>
        <ol className="ml-4 list-decimal text-xs text-slate-600 dark:text-slate-300">
          <li>In Brightspace, open <b>Calendar</b>, then click <b>Subscribe</b> (sometimes under the ⋯ or settings menu).</li>
          <li>Choose “All courses”, copy the link it shows, and paste it below.</li>
        </ol>
        <p className="text-xs text-slate-500">
          Also works with Canvas (Calendar → Calendar Feed), Google Calendar (Settings → your calendar → “Secret address in iCal format”) and Outlook (Publish calendar → ICS link).
        </p>
        <div className="flex flex-wrap gap-2">
          <input className="input w-36" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Calendar name" />
          <input className="input min-w-52 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… or webcal://…" aria-label="Calendar link" spellCheck={false} />
          <button
            type="button"
            className="btn-primary"
            disabled={!url.trim() || !name.trim() || !!busy}
            onClick={() =>
              run('add', async () => {
                const r = await window.api.addIcsSource(name, url);
                if (r.ok) setUrl('');
                return r.ok ? { ok: true, text: `Connected. ${r.message}` } : { ok: false, text: r.error ?? 'Could not connect.' };
              })
            }
          >
            {busy === 'add' ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </div>

      <div className="grid gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
        <div className="font-medium">📓 Notion</div>
        {!settings.hasNotionToken ? (
          <>
            <ol className="ml-4 list-decimal text-xs text-slate-600 dark:text-slate-300">
              <li>
                Go to <b>notion.so/profile/integrations</b>, click <b>New integration</b>, name it (e.g. “Say It Schedule It”), choose your workspace, type <b>Internal</b>, and save.
              </li>
              <li>Copy its <b>Internal Integration Secret</b> (starts with “ntn_”) and paste it below.</li>
              <li>
                In Notion, open your assignments/tasks database → <b>•••</b> (top right) → <b>Connections</b> → add your integration.
              </li>
            </ol>
            <div className="flex gap-2">
              <input type="password" className="input flex-1" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ntn_…" aria-label="Notion integration secret" autoComplete="off" spellCheck={false} />
              <button
                type="button"
                className="btn-primary"
                disabled={!token.trim() || !!busy}
                onClick={() =>
                  run('token', async () => {
                    const r = await window.api.setNotionToken(token);
                    if (!r.ok) return { ok: false, text: r.error ?? 'Could not connect to Notion.' };
                    setToken('');
                    await loadDbs();
                    return null;
                  })
                }
              >
                {busy === 'token' ? 'Checking…' : 'Connect Notion'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-emerald-700 dark:text-emerald-400">Notion connected (key stored encrypted).</span>
              <button type="button" className="btn py-0.5 text-xs" disabled={!!busy} onClick={() => void loadDbs()}>
                {busy === 'dbs' ? 'Loading…' : dbs ? 'Refresh list' : 'Choose databases…'}
              </button>
              <button
                type="button"
                className="btn py-0.5 text-xs text-red-600"
                disabled={!!busy}
                onClick={() => {
                  if (confirm('Disconnect Notion? Items synced from Notion will be removed from your calendar.')) void run('rmtoken', async () => { await window.api.clearNotionToken(); setDbs(null); return { ok: true, text: 'Notion disconnected.' }; });
                }}
              >
                Disconnect
              </button>
            </div>
            {dbs && (
              <ul className="grid gap-1">
                {dbs.map((d) => {
                  const connected = sources.some((s) => s.notionDatabaseId === d.id);
                  return (
                    <li key={d.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 truncate">{d.title}</span>
                      <span className="text-xs text-slate-500">{d.dateProperty ? `dates from “${d.dateProperty}”` : 'no date property'}</span>
                      <button
                        type="button"
                        className="btn py-0.5 text-xs"
                        disabled={connected || !d.dateProperty || !!busy}
                        onClick={() =>
                          run(`db-${d.id}`, async () => {
                            const r = await window.api.addNotionSource(d.id, d.title);
                            return r.ok ? { ok: true, text: `Connected. ${r.message}` } : { ok: false, text: r.error ?? 'Could not sync.' };
                          })
                        }
                      >
                        {connected ? 'Syncing ✓' : busy === `db-${d.id}` ? 'Adding…' : 'Sync this'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
      {msg && <p className={msg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}>{msg.text}</p>}
    </section>
  );
}
