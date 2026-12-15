// Usage:
//   npm run backup:now                       -> write an encrypted backup now (needs BACKUP_KEY)
//   npm run backup:restore -- <file.db.enc> <output.db>
//                                            -> decrypt a backup to a plain SQLite file
// Restoring never overwrites the live database: stop the app, then move the output into DATA_DIR/data.db yourself.
import fs from 'node:fs';
import path from 'node:path';

async function main() {
  const [cmd, input, output] = process.argv.slice(2);

  if (cmd === 'now') {
    const { runEncryptedBackup } = await import('../src/services/backup.service');
    const file = await runEncryptedBackup();
    if (!file) {
      console.error('BACKUP_KEY is not set; nothing written.');
      process.exit(1);
    }
    console.log(`Backup written: ${file}`);
    return;
  }

  if (cmd === 'restore') {
    if (!input || !output) {
      console.error('Usage: npm run backup:restore -- <backup.db.enc> <output.db>');
      process.exit(1);
    }
    const key = process.env.BACKUP_KEY;
    if (!key) {
      console.error('Set BACKUP_KEY to the key used when the backup was made.');
      process.exit(1);
    }
    if (fs.existsSync(output)) {
      console.error(`Refusing to overwrite existing file: ${output}`);
      process.exit(1);
    }
    const { decryptBuffer } = await import('../src/utils/backupCrypto');
    const plain = decryptBuffer(fs.readFileSync(input), key);
    fs.writeFileSync(output, plain, { mode: 0o600 });

    const Database = (await import('better-sqlite3')).default;
    const check = new Database(output, { readonly: true });
    const integrity = check.pragma('integrity_check', { simple: true });
    const sessions = (check.prepare('SELECT COUNT(*) AS n FROM sessions').get() as any).n;
    check.close();
    console.log(`Restored to ${path.resolve(output)} | integrity_check=${integrity} | sessions=${sessions}`);
    return;
  }

  console.error('Usage: backup.ts now | restore <in> <out>');
  process.exit(1);
}

main().catch(err => {
  console.error('Backup command failed:', err.message);
  process.exit(1);
});
