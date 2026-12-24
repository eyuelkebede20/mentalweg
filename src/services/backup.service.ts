import fs from 'node:fs';
import path from 'node:path';
import { rawSqlite } from '../db';
import { env } from '../env';

export { encryptBuffer, decryptBuffer } from '../utils/backupCrypto';
import { encryptBuffer } from '../utils/backupCrypto';

export function backupDir(): string {
  const base = process.env.DATA_DIR || process.cwd();
  return path.resolve(env.BACKUP_DIR || path.join(base, 'backups'));
}

/**
 * Takes a consistent SQLite snapshot (online backup API, safe while the app runs),
 * encrypts it, writes it to BACKUP_DIR and prunes old copies.
 * Copying the file off the server is done outside the app (see docs/BACKUP.md).
 */
export async function runEncryptedBackup(): Promise<string | null> {
  if (!env.BACKUP_KEY) return null;

  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const tmpPlain = path.join(dir, `.tmp-${stamp}.db`);
  const outFile = path.join(dir, `backup-${stamp}.db.enc`);

  try {
    await rawSqlite.backup(tmpPlain);
    const encrypted = encryptBuffer(fs.readFileSync(tmpPlain), env.BACKUP_KEY);
    fs.writeFileSync(outFile, encrypted, { mode: 0o600 });
  } finally {
    fs.rmSync(tmpPlain, { force: true });
  }

  const backups = fs.readdirSync(dir).filter(f => f.endsWith('.db.enc'))
    // Order by the timestamp, not the whole name: older files carry a different prefix.
    .sort((a, b) => a.slice(a.indexOf('-') + 1).localeCompare(b.slice(b.indexOf('-') + 1)));
  for (const old of backups.slice(0, Math.max(0, backups.length - env.BACKUP_KEEP))) {
    fs.rmSync(path.join(dir, old), { force: true });
  }
  return outFile;
}
