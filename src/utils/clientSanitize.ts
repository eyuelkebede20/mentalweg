import { clientsTable } from '../db/schema';

export function sanitizeClientForAdmin<T extends Record<string, any>>(client: T | null | undefined) {
  if (!client) return client;
  const {
    passwordHash: _passwordHash,
    resetToken: _resetToken,
    resetTokenExpiresAt: _resetTokenExpiresAt,
    googleId: _googleId,
    ...safe
  } = client;
  return safe;
}

export function getNextClientPublicId(tx: any): string {
  const rows = tx.select({ publicId: clientsTable.publicId }).from(clientsTable).all();
  const nums = rows
    .map((r: { publicId: string }) => parseInt(String(r.publicId || '').replace(/\D/g, ''), 10))
    .filter((n: number) => !isNaN(n));
  const nextNum = (nums.length ? Math.max(...nums) : 0) + 1;
  return `C-${nextNum.toString().padStart(4, '0')}`;
}
