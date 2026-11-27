import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import { atomicWrite } from './fsutil';

/**
 * The Anthropic API key lives only in the main process.
 * On disk it is encrypted with Electron safeStorage (Windows DPAPI, macOS Keychain, Linux libsecret/kwallet).
 * It is never sent to a renderer.
 */
export class SecretStore {
  private file: string;
  private cached: string | null | undefined;

  /**
   * @param fileName encrypted file in the user-data folder
   * @param envVar optional environment variable used when nothing is stored (handy on Linux / in development)
   */
  constructor(dir: string, fileName = 'api-key.enc', private envVar: string | null = 'ANTHROPIC_API_KEY') {
    this.file = path.join(dir, fileName);
  }

  private env(): string | null {
    return (this.envVar && process.env[this.envVar]) || null;
  }

  backend(): string {
    if (process.platform === 'win32') return 'Windows DPAPI';
    if (process.platform === 'darwin') return 'macOS Keychain';
    try {
      return safeStorage.getSelectedStorageBackend();
    } catch {
      return 'unknown';
    }
  }

  /** On Linux without a keyring Electron falls back to a hard-coded key ("basic_text"); we treat that as unavailable. */
  encryptionAvailable(): boolean {
    if (!safeStorage.isEncryptionAvailable()) return false;
    if (process.platform === 'linux') {
      const b = this.backend();
      if (b === 'basic_text' || b === 'unknown') return false;
    }
    return true;
  }

  set(key: string): void {
    if (!this.encryptionAvailable()) {
      throw new Error(
        `Secure storage is not available on this system, so the key was not saved. On Linux, install and unlock a keyring (GNOME Keyring or KWallet)${this.envVar ? `, or start the app with the ${this.envVar} environment variable set` : ''}.`,
      );
    }
    atomicWrite(this.file, safeStorage.encryptString(key));
    this.cached = key;
  }

  clear(): void {
    try {
      fs.rmSync(this.file, { force: true });
    } catch {
      /* ignore */
    }
    this.cached = null;
  }

  /** Stored key, or the ANTHROPIC_API_KEY environment variable as a fallback (useful on Linux and for development). */
  get(): string | null {
    if (this.cached === undefined) {
      this.cached = null;
      if (fs.existsSync(this.file)) {
        try {
          this.cached = safeStorage.decryptString(fs.readFileSync(this.file));
        } catch {
          this.cached = null;
        }
      }
    }
    return this.cached || this.env();
  }

  source(): 'stored' | 'env' | null {
    this.get();
    if (this.cached) return 'stored';
    return this.env() ? 'env' : null;
  }

  has(): boolean {
    return !!this.get();
  }
}
