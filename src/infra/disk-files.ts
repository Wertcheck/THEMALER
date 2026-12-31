/** Private upload storage. Files are never served over HTTP; names are random, not user-controlled. */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FileStore } from '../core/ports.ts';

export function diskFileStore(directory: string): FileStore {
  return {
    async save(data) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const key = randomUUID();
      await writeFile(join(directory, key), data, { mode: 0o600, flag: 'wx' });
      return key;
    },
    async listOlderThan(time) {
      const names = await readdir(directory).catch(() => []);
      const old: string[] = [];
      for (const name of names) {
        // A file may disappear between listing and inspecting it.
        const info = await stat(join(directory, name)).catch(() => null);
        if (info && info.mtimeMs < time) old.push(name);
      }
      return old;
    },
    async remove(key) {
      if (/^[0-9a-f-]{36}$/.test(key)) await rm(join(directory, key), { force: true });
    },
  };
}
