import fs from 'node:fs';
import path from 'node:path';

/** Write a file atomically: write a temp file next to it, then rename over the original. */
export function atomicWrite(file: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    if (typeof data === "string") fs.writeSync(fd, data);
    else fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

/** Read JSON; on a corrupt file, keep a copy aside and return the fallback. */
export function readJson<T>(file: string, fallback: T): { value: T; recovered: boolean } {
  if (!fs.existsSync(file)) return { value: fallback, recovered: false };
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) as T, recovered: false };
  } catch {
    const aside = `${file}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(file, aside);
    } catch {
      /* ignore */
    }
    return { value: fallback, recovered: true };
  }
}
