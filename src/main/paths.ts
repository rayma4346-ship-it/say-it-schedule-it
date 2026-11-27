import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

/** Folder with icons and the default prompt file (shipped as extraResources when packaged). */
export function resourcesDir(): string {
  return app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'resources');
}

export function iconPath(name: string): string {
  return path.join(resourcesDir(), 'icons', name);
}

function bundledRubric(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'prompts', 'priority-rubric.md') : path.join(app.getAppPath(), 'prompts', 'priority-rubric.md');
}

/**
 * The priority rubric file the app reads on every request.
 *  - Development: prompts/priority-rubric.md in the repo.
 *  - Installed app: priority-rubric.md in the user-data folder (seeded from the bundled default on first use).
 */
export function rubricPath(): string {
  if (!app.isPackaged) return bundledRubric();
  const p = path.join(app.getPath('userData'), 'priority-rubric.md');
  if (!fs.existsSync(p)) fs.copyFileSync(bundledRubric(), p);
  return p;
}

export function readRubric(): string {
  try {
    return fs.readFileSync(rubricPath(), 'utf8');
  } catch {
    return fs.readFileSync(bundledRubric(), 'utf8');
  }
}

export function resetRubric(): void {
  if (app.isPackaged) fs.copyFileSync(bundledRubric(), path.join(app.getPath('userData'), 'priority-rubric.md'));
}
