import path from 'node:path';
import fs from 'node:fs';

function resolveDataBaseDir(): string {
  return process.env.DATA_DIR || (process.env.VERCEL ? '/tmp' : process.cwd());
}

/**
 * Returns the public uploads directory path (CMS assets, posters, materials).
 * In production with a persistent volume (e.g. Railway /data),
 * uploads are placed in ${DATA_DIR}/uploads so they persist across redeployments.
 */
export function getUploadsDir(): string {
  const dir = path.resolve(resolveDataBaseDir(), 'uploads');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Returns the private receipts directory path (never served via static routes).
 * Receipt screenshots are stored here and served only via authenticated admin routes.
 */
export function getPrivateReceiptsDir(): string {
  const dir = path.resolve(resolveDataBaseDir(), 'private-receipts');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}
