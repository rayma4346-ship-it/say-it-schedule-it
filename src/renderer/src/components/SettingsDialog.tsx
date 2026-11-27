import { useState, type KeyboardEvent } from 'react';
import type { Priority, PublicSettings, ReminderLeadTimes } from '../../../shared/types';
import { DEFAULT_SETTINGS } from '../../../shared/types';
import { Modal } from './Modal';
import { SourcesSection } from './SourcesSection';
import { SyncSection } from './SyncSection';

export function leadsToText(mins: number[]): string {
  return mins.map((m) => (m === 0 ? '0' : m % 1440 === 0 ? `${m / 1440}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`)).join(', ');
}

export function textToLeads(s: string): number[] | null {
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

export function SettingsDialog({ settings, onClose, firstRun }: { settings: PublicSettings; onClose: () => void; firstRun?: boolean }) {
  const phone = settings.platform === 'android' || settings.platform === 'web';
  const [key, setKey] = useState('');
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [hotkeyMsg, setHotkeyMsg] = useState<string | null>(null);
  const [leads, setLeads] = useState<Record<Priority, string>>({
    High: leadsToText(settings.reminderLeadTimes.High),
    Medium: leadsToText(settings.reminderLeadTimes.Medium),
    Low: leadsToText(settings.reminderLeadTimes.Low),
  });
  const [leadErr, setLeadErr] = useState<string | null>(null);
  const [allDayTime, setAllDayTime] = useState(settings.allDayReminderTime);

  const saveKey = async () => {
    const r = await window.api.setApiKey(key);
    if (r.ok) {
      setKey('');
      setKeyMsg({ ok: true, text: 'Saved (encrypted). Checking it…' });
      const t = await window.api.testApiKey();
      setKeyMsg(t.ok ? { ok: true, text: 'Key saved and working.' } : { ok: false, text: `Saved, but the test failed: ${t.error}` });
    } else setKeyMsg({ ok: false, text: r.error ?? 'Could not save the key.' });
  };

  const saveHotkey = async (acc: string) => {
    setHotkey(acc);
    const r = await window.api.updateSettings({ hotkey: acc });
    setHotkeyMsg(r.ok ? 'Shortcut updated.' : (r.error ?? 'Could not set shortcut.'));
    if (!r.ok) setHotkey(r.settings.hotkey);
  };

  const saveLeads = async () => {
    const parsed: Partial<ReminderLeadTimes> = {};
    for (const p of ['High', 'Medium', 'Low'] as Priority[]) {
      const v = textToLeads(leads[p]);
      if (!v) return setLeadErr(`Couldn't read the ${p} lead times. Use values like "1d, 1h, 15m".`);
      parsed[p] = v;
    }
    setLeadErr(null);
    await window.api.updateSettings({ reminderLeadTimes: parsed as ReminderLeadTimes, allDayReminderTime: allDayTime });
    setLeadErr('Saved.');
  };

  return (
    <Modal title="Settings" onClose={onClose} wide footer={<button type="button" className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="grid gap-6 text-sm">
        <section className="grid gap-2">
          <h3 className="font-semibold">Anthropic API key</h3>
          {firstRun && !settings.hasApiKey && <p className="rounded-md bg-indigo-50 p-2 text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-200">Welcome! Paste your API key to turn on AI parsing. Everything else works without it.</p>}
          <p className="text-slate-600 dark:text-slate-300">
            Status:{' '}
            {settings.apiKeySource === 'stored' ? (
              <strong className="text-emerald-700 dark:text-emerald-400">key saved</strong>
            ) : settings.apiKeySource === 'env' ? (
              <strong className="text-emerald-700 dark:text-emerald-400">using ANTHROPIC_API_KEY from the environment</strong>
            ) : (
              <strong>no key</strong>
            )}
            {settings.encryptionAvailable && <> · saved keys are encrypted with {settings.encryptionBackend}{phone ? '' : " and only used by the app's background process"}</>}. Get a key at console.anthropic.com → API Keys.
          </p>
          {!settings.encryptionAvailable && (
            <p className="badge-check">Secure storage isn't available on this system, so keys can't be saved. Install/unlock a keyring, or launch the app with ANTHROPIC_API_KEY set.</p>
          )}
          <div className="flex gap-2">
            <input
              type="password"
              className="input flex-1"
              placeholder="sk-ant-…"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && key && saveKey()}
              autoComplete="off"
              spellCheck={false}
              autoFocus={firstRun}
            />
            <button type="button" className="btn-primary" disabled={!key} onClick={saveKey}>
              Save
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn" disabled={!settings.hasApiKey} onClick={async () => { const t = await window.api.testApiKey(); setKeyMsg(t.ok ? { ok: true, text: 'Key works.' } : { ok: false, text: t.error ?? 'Test failed' }); }}>
              Test key
            </button>
            <button type="button" className="btn" disabled={settings.apiKeySource !== 'stored'} onClick={async () => { await window.api.clearApiKey(); setKeyMsg({ ok: true, text: 'Key removed.' }); }}>
              Remove key
            </button>
          </div>
          {keyMsg && <p className={keyMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}>{keyMsg.text}</p>}
          <p className="text-xs text-slate-500">Models: {settings.model} for reading text and images · {settings.chatModel} for planning chats</p>
        </section>

        <SyncSection settings={settings} />

        {phone ? (
          <section className="grid gap-1">
            <h3 className="font-semibold">Brightspace, Notion and the priority rubric</h3>
            <p className="text-slate-600 dark:text-slate-300">Set these up in the computer app. Due dates from Brightspace and Notion reach your phone through sync.</p>
          </section>
        ) : (
          <SourcesSection settings={settings} />
        )}

        {!phone && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Quick-add shortcut</h3>
          <div className="flex items-center gap-2">
            <input
              className="input w-72 font-mono"
              value={hotkey}
              readOnly
              aria-label="Press a key combination"
              onKeyDown={(e) => {
                e.preventDefault();
                const acc = acceleratorFromEvent(e);
                if (acc) void saveHotkey(acc);
              }}
            />
            <button type="button" className="btn" onClick={() => saveHotkey(DEFAULT_SETTINGS.hotkey)}>
              Reset
            </button>
          </div>
          <p className="text-xs text-slate-500">Click the box and press a combination (with Ctrl, Alt or Shift). {settings.hotkeyRegistered ? '' : '⚠ The current shortcut is not active (another app may be using it).'}</p>
          {hotkeyMsg && <p className="text-xs">{hotkeyMsg}</p>}
        </section>
        )}

        <section className="grid gap-2">
          <h3 className="font-semibold">Reminders</h3>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.notificationsEnabled} onChange={(e) => window.api.updateSettings({ notificationsEnabled: e.target.checked })} />
            {phone ? 'Show reminder notifications' : 'Show desktop notifications (works while the app is in the tray)'}
          </label>
          <div className="grid grid-cols-[6rem_1fr] items-center gap-2">
            {(['High', 'Medium', 'Low'] as Priority[]).map((p) => (
              <label key={p} className="contents">
                <span>{p}</span>
                <input className="input" value={leads[p]} placeholder="none" onChange={(e) => setLeads({ ...leads, [p]: e.target.value })} />
              </label>
            ))}
            <span>All-day items</span>
            <label className="flex items-center gap-2">
              remind relative to <input type="time" className="input w-auto" value={allDayTime} onChange={(e) => setAllDayTime(e.target.value)} /> on the day
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn" onClick={saveLeads}>
              Save reminder times
            </button>
            <span className="text-xs text-slate-500">Lead times before start, e.g. "1d, 1h" or "15m". Leave empty for none.</span>
          </div>
          {leadErr && <p className="text-xs">{leadErr}</p>}
        </section>

        {!phone && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Startup</h3>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.launchAtLogin} disabled={settings.platform === 'linux'} onChange={(e) => window.api.updateSettings({ launchAtLogin: e.target.checked })} />
            Launch at login (starts in the tray){settings.platform === 'linux' ? ' - not supported on Linux' : ''}
          </label>
        </section>
        )}

        {!phone && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Priority rubric</h3>
          <p className="text-slate-600 dark:text-slate-300">The AI follows this file when it assigns priorities. Edits apply to the next thing you type.</p>
          <code className="block overflow-x-auto rounded bg-slate-100 p-2 text-xs dark:bg-slate-800">{settings.rubricPath}</code>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => window.api.openRubric()}>
              Open rubric file
            </button>
            <button type="button" className="btn" onClick={() => window.api.resetRubric()}>
              Reset to default
            </button>
          </div>
        </section>
        )}

        {!phone && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Your data</h3>
          <p className="text-slate-600 dark:text-slate-300">All events stay on this computer (time zone {settings.timeZone}). Only the text you type is sent to the Claude API for parsing.</p>
          <div>
            <button type="button" className="btn" onClick={() => window.api.openDataFolder()}>
              Open data folder
            </button>
          </div>
        </section>
        )}
      </div>
    </Modal>
  );
}
