// Runs electron-builder. On Windows this is a plain pass-through.
//
// On macOS/Linux, building the Windows NSIS installer normally needs Wine, because
// electron-builder runs a stub installer once to produce the uninstaller. electron-builder
// also ships a pure-JavaScript way to extract that uninstaller (it uses it on modern macOS).
// Here we use that path on every non-Windows host, so cross-building the Windows
// installer works without Wine. The result is the same installer + uninstaller.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

if (process.platform !== 'win32' && process.env.SIS_USE_WINE !== '1') {
  const macosVersion = require('app-builder-lib/out/util/macosVersion.js');
  macosVersion.isMacOsCatalina = () => true;
}

// Hand over to the regular electron-builder CLI with the same arguments.
require('electron-builder/out/cli/cli.js');
