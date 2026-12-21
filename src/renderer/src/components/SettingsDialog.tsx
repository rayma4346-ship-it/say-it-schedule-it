import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Priority, PublicSettings, ReminderLeadTimes } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/types';
import { useApp, type SettingsTab } from '../lib/app';
import { Modal } from './Modal';
import { SourcesSection } from './SourcesSection';
import { SyncSection } from './SyncSection';

function leadsToText(mins: number[]): string {
  return mins.map((m) => (m === 0 ? '0' : m % 1440 === 0 ? `${m / 1440}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`)).join(', ');
}

function textToLeads(s: string): number[] | null {
  const parts = s.split(/[,\s]+/).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    const m = /^(\d+(?:\.\d+)?)(d|h|m)?$/i.exec(p);
    if (!m) return null;
    const n = Number(m[1]);
    const unit = (m[2] ?? 'm').toLowerCase();
    out.push(Math.round(unit === 'd' ? n * 1440 : unit === 'h' ? n * 60 : n));
  }
  return [...new Set(out)].sort((a, b) => b - a);
}

function acceleratorFromEvent(e: KeyboardEvent): string | null {
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('CommandOrControl');
  if (e.metaKey && !e.ctrlKey) mods.push('Super');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (!mods.length) return null;
  let k = key.length === 1 ? key.toUpperCase() : key;
  if (key === ' ') k = 'Space';
  if (e.code.startsWith('Key')) k = e.code.slice(3);
  if (e.code.startsWith('Digit')) k = e.code.slice(5);
  const map: Record<string, string> = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc' };
  k = map[k] ?? k;
  return [...mods, k].join('+');
}
const prettyKeys = (acc: string) => acc.replace('CommandOrControl', 'Ctrl').replace('Super', 'Win').split('+').join(' + ');

const TABS: readonly (readonly [SettingsTab, string])[] = [
  ['ai', 'AI'],
  ['sync', 'Sync'],
  ['calendars', 'Calendars'],
  ['reminders', 'Reminders'],
  ['general', 'General'],
];

export function SettingsDialog({ settings, tab: initial, onClose }: { settings: PublicSettings; tab: SettingsTab; onClose: () => void }) {
  const [tab, setTab] = useState(initial);
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <div className="flex gap-6 max-sm:flex-col max-sm:gap-4">
        <nav className="no-bar flex shrink-0 gap-0.5 max-sm:-mx-5 max-sm:overflow-x-auto max-sm:px-5 sm:w-32 sm:flex-col" aria-label="Settings sections">
          {TABS.filter(([t]) => t !== 'general' || !isPhone(settings)).map(([t, label]) => (
            <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} className={`nav-item max-sm:w-auto ${tab === t ? 'nav-on' : ''}`} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="min-h-80 min-w-0 flex-1 sm:pt-1">
          {tab === 'ai' && <AiSettings settings={settings} />}
          {tab === 'sync' && <SyncSection settings={settings} />}
          {tab === 'calendars' && <SourcesSection settings={settings} />}
          {tab === 'reminders' && <ReminderSettings settings={settings} />}
          {tab === 'general' && <GeneralSettings settings={settings} />}
        </div>
      </div>
    </Modal>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid justify-items-start gap-2 [&>.input]:justify-self-stretch">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  );
}

const isPhone = (s: PublicSettings) => s.platform === 'android' || s.platform === 'web';

function AiSettings({ settings }: { settings: PublicSettings }) {
  const phone = isPhone(settings);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<{ ok: boolean; text: string }>) => {
    setBusy(true);
    try {
      setMsg(await fn());
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const r = await window.api.setApiKey(key);
      if (!r.ok) return { ok: false, text: r.error ?? "Couldn't save the key." };
      setKey('');
      const t = await window.api.testApiKey();
      return t.ok ? { ok: true, text: 'Saved, and it works.' } : { ok: false, text: `Saved, but Claude didn't accept it: ${t.error}` };
    });
  return (
    <div className="grid gap-7">
      <Part title="Anthropic API key">
        <p className="text-muted">
          {settings.apiKeySource === 'stored'
            ? `A key is saved on this ${phone ? 'phone' : 'computer'}, encrypted.`
            : settings.apiKeySource === 'env'
              ? 'Using the ANTHROPIC_API_KEY environment variable.'
              : 'Needed for reading text, photos and syllabi, and for the assistant. Make one at console.anthropic.com under API Keys.'}
        </p>
        {!settings.encryptionAvailable && <p className="text-warn">Secure storage isn't available on this system, so a key can't be saved. Unlock your keyring, or start the app with ANTHROPIC_API_KEY set.</p>}
        <form
          className="flex w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (key && !busy) void save();
          }}
        >
          <input type="password" className="input" placeholder={settings.hasApiKey ? 'Paste a new key to replace it' : 'sk-ant-…'} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} aria-label="API key" data-autofocus />
          <button type="submit" className="btn-primary" disabled={!key || busy}>
            Save
          </button>
        </form>
        {settings.hasApiKey && (
          <div className="-ml-2 flex">
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run(async () => { const t = await window.api.testApiKey(); return t.ok ? { ok: true, text: 'The key works.' } : { ok: false, text: t.error ?? "The key didn't work." }; })}>
              Test
            </button>
            {settings.apiKeySource === 'stored' && (
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run(async () => (await window.api.clearApiKey(), { ok: true, text: 'Key removed.' }))}>
                Remove
              </button>
            )}
          </div>
        )}
        {msg && <p className={msg.ok ? 'text-good' : 'text-alert'}>{msg.text}</p>}
        <p className="text-xs text-muted">Only what you type, attach or ask about is sent to Claude. Model: {settings.model}.</p>
      </Part>
      {!phone && (
        <Part title="How priorities are chosen">
          <p className="text-muted">The AI follows a text file you can edit. Changes apply to the next thing you add.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => void window.api.openRubric()}>
              Open the file
            </button>
            <button type="button" className="btn-quiet" onClick={() => void run(async () => (await window.api.resetRubric(), { ok: true, text: 'The priority file is back to the default.' }))}>
              Reset
            </button>
          </div>
        </Part>
      )}
    </div>
  );
}

function ReminderSettings({ settings }: { settings: PublicSettings }) {
  const [leads, setLeads] = useState<Record<Priority, string>>({ High: leadsToText(settings.reminderLeadTimes.High), Medium: leadsToText(settings.reminderLeadTimes.Medium), Low: leadsToText(settings.reminderLeadTimes.Low) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (p: Priority) => {
    const v = textToLeads(leads[p]);
    if (!v) return setMsg({ ok: false, text: `I couldn't read “${leads[p]}”. Write times like 1d, 2h or 15m.` });
    setMsg(null);
    await window.api.updateSettings({ reminderLeadTimes: { ...settings.reminderLeadTimes, [p]: v } as ReminderLeadTimes });
  };
  return (
    <div className="grid gap-7">
      <label className="flex items-center gap-2.5">
        <input type="checkbox" checked={settings.notificationsEnabled} onChange={(e) => void window.api.updateSettings({ notificationsEnabled: e.target.checked })} />
        Remind me before things start or are due
      </label>
      <Part title="How long before">
        <p className="text-muted">For example “1d, 1h” gives two reminders. Leave a box empty for none.</p>
        <div className="grid w-full grid-cols-3 gap-3">
          {(['High', 'Medium', 'Low'] as Priority[]).map((p) => (
            <label key={p} className="field">
              <span className="label">{p} priority</span>
              <input className="input" value={leads[p]} placeholder="None" onChange={(e) => setLeads({ ...leads, [p]: e.target.value })} onBlur={() => void save(p)} />
            </label>
          ))}
        </div>
        <label className="mt-1 flex items-center gap-2 text-muted">
          All-day items count from
          <input type="time" className="input w-auto" defaultValue={settings.allDayReminderTime} onBlur={(e) => e.target.value && void window.api.updateSettings({ allDayReminderTime: e.target.value })} />
        </label>
        {msg && <p className={msg.ok ? 'text-good' : 'text-alert'}>{msg.text}</p>}
      </Part>
    </div>
  );
}

/** Computer only: none of this exists on the phone. */
function GeneralSettings({ settings }: { settings: PublicSettings }) {
  const { flash } = useApp();
  const [hotkeyErr, setHotkeyErr] = useState<string | null>(null);
  const saveHotkey = async (hotkey: string) => {
    const r = await window.api.updateSettings({ hotkey });
    setHotkeyErr(r.ok ? null : (r.error ?? "Couldn't use that shortcut."));
  };
  const importIcs = async () => {
    const r = await window.api.importIcs();
    if (r.ok) flash([`Imported ${r.added}`, r.updated && `updated ${r.updated}`, r.skipped && `skipped ${r.skipped}`].filter(Boolean).join(', '), 'events');
    else if (!r.canceled) flash(r.error ?? "Couldn't import that file.");
  };
  const exportIcs = async () => {
    const r = await window.api.exportIcs();
    if (r.ok) flash(`Exported ${r.count} items`);
    else if (!r.canceled) flash(r.error ?? "Couldn't export.");
  };
  return (
    <div className="grid gap-7">
      <Part title="Quick add from anywhere">
        <div className="flex items-center gap-2">
          <input
            className="input w-56"
            value={prettyKeys(settings.hotkey)}
            readOnly
            aria-label="Shortcut: press a new key combination"
            onKeyDown={(e) => {
              if (e.key === 'Tab') return;
              e.preventDefault();
              const acc = acceleratorFromEvent(e);
              if (acc) void saveHotkey(acc);
            }}
          />
          {settings.hotkey !== DEFAULT_SETTINGS.hotkey && (
            <button type="button" className="btn-quiet" onClick={() => void saveHotkey(DEFAULT_SETTINGS.hotkey)}>
              Reset
            </button>
          )}
        </div>
        <p className={hotkeyErr || !settings.hotkeyRegistered ? 'text-alert' : 'text-xs text-muted'}>
          {hotkeyErr ?? (settings.hotkeyRegistered ? 'Click the box and press the keys you want.' : 'Another app is using this shortcut. Click the box and press different keys.')}
        </p>
      </Part>
      <label className="flex items-center gap-2.5">
        <input type="checkbox" checked={settings.launchAtLogin} disabled={settings.platform === 'linux'} onChange={(e) => void window.api.updateSettings({ launchAtLogin: e.target.checked })} />
        Start with the computer, so reminders always work
      </label>
      <Part title="Calendar files">
        <p className="text-muted">Bring in or save an .ics file, which other calendar apps can read.</p>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => void importIcs()}>
            Import
          </button>
          <button type="button" className="btn" onClick={() => void exportIcs()}>
            Export
          </button>
        </div>
      </Part>
      <Part title="Your data">
        <p className="text-muted">Everything is stored on this computer. Times are in {settings.timeZone.replace(/_/g, ' ')}.</p>
        <button type="button" className="btn" onClick={() => void window.api.openDataFolder()}>
          Open the folder
        </button>
      </Part>
    </div>
  );
}
