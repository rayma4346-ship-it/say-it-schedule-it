import path from 'node:path';
import { BrowserWindow, nativeTheme, screen, shell, type BrowserWindowConstructorOptions } from 'electron';
import type { SettingsStore } from './settings';
import { iconPath } from './paths';
import { APP_NAME } from '../core/config';

const preload = path.join(__dirname, '../preload/index.js');

function secureWebPreferences(): BrowserWindowConstructorOptions['webPreferences'] {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    spellcheck: true,
  };
}

/** Every window: no popups, no navigation away from the app; https links open in the system browser. */
function lockDown(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault();
  });
}

function load(win: BrowserWindow, page: 'index' | 'quick'): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void win.loadURL(`${devUrl}/${page}.html`);
  else void win.loadFile(path.join(__dirname, `../renderer/${page}.html`));
}

export function isAppUrl(url: string): boolean {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl && url.startsWith(devUrl)) return true;
  return url.startsWith('file://');
}

const bg = () => (nativeTheme.shouldUseDarkColors ? '#0b0f17' : '#f8fafc');

function boundsVisible(b: { x?: number; y?: number; width: number; height: number }): boolean {
  if (b.x === undefined || b.y === undefined) return false;
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x! + 100 > a.x && b.x! < a.x + a.width - 100 && b.y! >= a.y - 10 && b.y! < a.y + a.height - 100;
  });
}

export function createMainWindow(settings: SettingsStore, opts: { show: boolean; isQuitting: () => boolean; onHiddenToTray: () => void }): BrowserWindow {
  const saved = settings.get().windowBounds;
  const width = Math.max(800, saved?.width ?? 1280);
  const height = Math.max(560, saved?.height ?? 820);
  const win = new BrowserWindow({
    width,
    height,
    ...(saved && boundsVisible(saved) ? { x: saved.x, y: saved.y } : {}),
    minWidth: 800,
    minHeight: 560,
    show: false,
    title: APP_NAME,
    icon: iconPath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: bg(),
    autoHideMenuBar: true,
    webPreferences: secureWebPreferences(),
  });
  win.setMenuBarVisibility(false);
  lockDown(win);
  if (saved?.maximized) win.maximize();

  win.once('ready-to-show', () => {
    if (opts.show) win.show();
  });

  let timer: NodeJS.Timeout | undefined;
  const saveBounds = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (win.isDestroyed() || win.isMinimized()) return;
      const maximized = win.isMaximized();
      const b = maximized ? (settings.get().windowBounds ?? win.getNormalBounds()) : win.getBounds();
      settings.update({ windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, maximized } });
    }, 400);
  };
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  win.on('maximize', saveBounds);
  win.on('unmaximize', saveBounds);

  // Closing the window keeps the app running in the tray.
  win.on('close', (e) => {
    if (!opts.isQuitting()) {
      e.preventDefault();
      win.hide();
      opts.onHiddenToTray();
    }
  });

  load(win, 'index');
  return win;
}

export const QUICK_WIDTH = 640;
export const QUICK_MIN_HEIGHT = 96;

export function createQuickWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: QUICK_WIDTH,
    height: QUICK_MIN_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: `${APP_NAME} - Quick add`,
    backgroundColor: bg(),
    webPreferences: secureWebPreferences(),
  });
  lockDown(win);
  load(win, 'quick');
  return win;
}

export function showQuickWindow(win: BrowserWindow): void {
  const point = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(point).workArea;
  const [w] = win.getSize();
  win.setPosition(Math.round(area.x + (area.width - w) / 2), Math.round(area.y + area.height * 0.22));
  win.show();
  win.focus();
  win.webContents.send('quick:shown');
}

export function resizeQuickWindow(win: BrowserWindow, height: number): void {
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  const h = Math.max(QUICK_MIN_HEIGHT, Math.min(Math.round(height), Math.round(area.height * 0.75)));
  win.setResizable(true);
  win.setSize(QUICK_WIDTH, h);
  win.setResizable(false);
}
