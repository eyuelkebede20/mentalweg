import crypto from 'node:crypto';

/**
 * Backup file format (".db.enc"):
 *   "YWBK1" (5 bytes) | salt (16) | iv (12) | authTag (16) | AES-256-GCM ciphertext
 * Key = scrypt(BACKUP_KEY, salt, 32). Restore with `npm run backup:restore`.
 */
const MAGIC = Buffer.from('YWBK1');

export function encryptBuffer(plain: Buffer, passphrase: string): Buffer {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptBuffer(blob: Buffer, passphrase: string): Buffer {
  if (!blob.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not a backup file (bad header).');
  let o = MAGIC.length;
  const salt = blob.subarray(o, (o += 16));
  const iv = blob.subarray(o, (o += 12));
  const tag = blob.subarray(o, (o += 16));
  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(blob.subarray(o)), decipher.final()]);
}
