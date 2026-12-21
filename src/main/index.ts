import { app, BrowserWindow, globalShortcut, Menu, nativeImage, Notification, session, Tray } from 'electron';
import { APP_ID, APP_NAME } from '../core/config';
import path from 'node:path';
import { EventStore, type EventsFile } from '../core/store';
import { atomicWrite, readJson } from './fsutil';
import { SettingsStore } from './settings';
import { SecretStore } from './secrets';
import { broadcast, publicSettings, registerIpc, type IpcContext } from './ipc';
import { ReminderService } from './reminderService';
import { createMainWindow, createQuickWindow, resizeQuickWindow, showQuickWindow } from './windows';
import { iconPath, readRubric } from './paths';
import { ChatSession } from '../core/chat';
import { SyncService } from './syncService';
import { ResearchSync } from './researchSync';
import { ResearchStore, type ResearchFile } from '../core/researchStore';
import { GradeStore, type GradesFile } from '../core/gradeStore';
import { SyncEngine, type SyncSecrets } from '../core/syncEngine';
import { googleConfig } from '../core/buildConfig';

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// Single-instance lock: a second launch focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let quickWindow: BrowserWindow | null = null;
  let tray: Tray | null = null;
  let quitting = false;
  let hotkeyOk = false;
  let registeredHotkey: string | null = null;

  const startHidden = process.argv.includes('--hidden');

  app.on('second-instance', () => showMain());

  function showMain(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  function showQuick(): void {
    if (!quickWindow || quickWindow.isDestroyed()) quickWindow = createQuickWindow();
    if (quickWindow.webContents.isLoading()) quickWindow.webContents.once('did-finish-load', () => showQuickWindow(quickWindow!));
    else showQuickWindow(quickWindow);
  }

  function applyHotkey(accelerator: string): boolean {
    if (registeredHotkey) globalShortcut.unregister(registeredHotkey);
    registeredHotkey = null;
    try {
      hotkeyOk = globalShortcut.register(accelerator, showQuick);
    } catch {
      hotkeyOk = false;
    }
    if (hotkeyOk) registeredHotkey = accelerator;
    return hotkeyOk;
  }

  app.whenReady().then(() => {
    const dir = app.getPath('userData');
    const eventsFile = path.join(dir, 'events.json');
    const eventsRead = readJson<EventsFile | null>(eventsFile, null);
    const store = new EventStore(eventsRead.value, (json) => atomicWrite(eventsFile, json));
    const settings = new SettingsStore(dir);
    const secrets = new SecretStore(dir);
    const notionToken = new SecretStore(dir, 'notion-token.enc', 'NOTION_TOKEN');
    const gradesFile = path.join(dir, 'grades.json');
    const grades = new GradeStore(readJson<GradesFile | null>(gradesFile, null).value, (json) => atomicWrite(gradesFile, json));
    const researchFile = path.join(dir, 'research.json');
    const research = new ResearchStore(readJson<ResearchFile | null>(researchFile, null).value, (json) => atomicWrite(researchFile, json));
    // Google sign-in token + sync password, encrypted with the OS key store like the API key.
    const syncVault = new SecretStore(dir, 'sync-secrets.enc', null);
    const devVault = new Map<string, string>(); // development only, when the OS has no keyring
    const useDevVault = !app.isPackaged && process.env.SIS_INSECURE_SECRETS === '1';
    const readVault = (): Record<string, string> => {
      if (useDevVault) return Object.fromEntries(devVault);
      try {
        return JSON.parse(syncVault.get() ?? '{}');
      } catch {
        return {};
      }
    };
    const syncSecrets: SyncSecrets = {
      get: async (k) => readVault()[k] ?? null,
      set: async (k, v) => {
        const all = readVault();
        if (v === null) delete all[k];
        else all[k] = v;
        if (useDevVault) {
          devVault.clear();
          for (const [a, b] of Object.entries(all)) devVault.set(a, b);
        } else syncVault.set(JSON.stringify(all));
      },
    };
    let syncEngine = new SyncEngine({
      events: store,
      grades,
      research,
      secrets: syncSecrets,
      google: () => googleConfig(settings.get()),
      onStatus: (s) => broadcast('sync:status', s),
    });
    const chat = new ChatSession({
      apiKey: () => secrets.get(),
      rubric: readRubric,
      events: () => store.list(),
      sources: () => settings.get().sources,
      courses: () => grades.list(),
    });
    const sync = new SyncService(store, settings, notionToken, {
      apiKey: () => secrets.get(),
      rubric: readRubric,
      courses: () => grades.list(),
      onChanged: () => broadcast('settings:changed', publicSettings(ipcCtx)),
      onNotificationClick: () => showMain(),
    });

    const researchSync = new ResearchSync(research, settings, {
      queryNotion: (id) => sync.queryNotion(id),
      onChanged: () => broadcast('settings:changed', publicSettings(ipcCtx)),
    });

    // The renderer never needs device permissions (camera, geolocation, ...). Notifications come from the main process.
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    session.defaultSession.setPermissionCheckHandler(() => false);

    function applyLoginItem(enabled: boolean): void {
      if (process.platform === 'linux') return; // not supported by Electron on Linux
      app.setLoginItemSettings({ openAtLogin: enabled, args: enabled ? ['--hidden'] : [] });
    }

    mainWindow = createMainWindow(settings, {
      show: !startHidden,
      isQuitting: () => quitting,
      onHiddenToTray: () => {
        if (!settings.get().shownTrayHint && Notification.isSupported()) {
          new Notification({ title: APP_NAME, body: 'Still running in the system tray. Reminders will keep working. Right-click the tray icon to quit.', icon: iconPath('icon.png') }).show();
          settings.update({ shownTrayHint: true });
        }
      },
    });
    quickWindow = createQuickWindow();
    // Stays open while the file picker is showing; cleared when the window gets focus back.
    let quickHeld = false;
    quickWindow.on('focus', () => setTimeout(() => (quickHeld = false), 300));
    quickWindow.on('blur', () => {
      // Hide when focus moves elsewhere, but keep whatever was typed.
      if (quickWindow && !quickHeld && !quickWindow.webContents.isDevToolsOpened()) quickWindow.hide();
    });

    const ipcCtx: IpcContext = {
      store,
      settings,
      secrets,
      notionToken,
      chat,
      sync,
      grades,
      research,
      researchSync,
      get syncEngine() {
        return syncEngine;
      },
      restartSync: () => {
        syncEngine.stop();
        syncEngine = new SyncEngine({ events: store, grades, research, secrets: syncSecrets, google: () => googleConfig(settings.get()), onStatus: (s) => broadcast('sync:status', s) });
        void syncEngine.start();
      },
      mainWindow: () => mainWindow,
      quickWindow: () => quickWindow,
      showMain,
      hideQuick: () => quickWindow?.hide(),
      holdQuick: () => {
        quickHeld = true;
      },
      resizeQuick: (h) => quickWindow && resizeQuickWindow(quickWindow, h),
      applyHotkey,
      hotkeyRegistered: () => hotkeyOk,
      applyLoginItem,
    };
    registerIpc(ipcCtx);
    sync.start();
    researchSync.start();
    void syncEngine.start();

    store.onChange((snap) => broadcast('events:changed', snap));
    grades.onChange((snap) => broadcast('grades:changed', snap));
    research.onChange((snap) => broadcast('research:changed', snap));

    // Tray
    const trayImg = nativeImage.createFromPath(iconPath(process.platform === 'win32' ? 'icon.ico' : 'tray.png'));
    tray = new Tray(process.platform === 'darwin' ? trayImg.resize({ width: 18, height: 18 }) : trayImg);
    tray.setToolTip(APP_NAME);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Quick Add…', click: showQuick },
        { label: 'Open', click: showMain },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ]),
    );
    tray.on('click', showMain);

    applyHotkey(settings.get().hotkey);
    if (process.platform !== 'linux') {
      const current = app.getLoginItemSettings().openAtLogin;
      if (current !== settings.get().launchAtLogin) applyLoginItem(settings.get().launchAtLogin);
    }

    const reminders = new ReminderService(dir, store, settings, (r) => {
      showMain();
      mainWindow?.webContents.send('focus-event', { eventId: r.eventId, start: r.occurrenceStart });
    });
    reminders.start();

    if (eventsRead.recovered) {
      new Notification({ title: APP_NAME, body: 'Your events file was unreadable and has been set aside; starting with an empty calendar.' }).show();
    }

    app.on('activate', showMain);
    app.on('before-quit', () => {
      quitting = true;
      reminders.stop();
      sync.stop();
      researchSync.stop();
      chat.stop();
      syncEngine.stop();
    });
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());
  // Keep running in the tray when all windows are closed.
  app.on('window-all-closed', () => {
    /* stay alive */
  });
}
