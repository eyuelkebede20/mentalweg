import fs from 'node:fs';
import path from 'node:path';
import { and, eq, isNotNull, lt } from 'drizzle-orm';
import { db } from '../db';
import { paymentsTable } from '../db/schema';
import { getPrivateReceiptsDir } from '../utils/paths';
import { getSettings } from './settings.service';

/**
 * Deletes receipt screenshots of settled (verified) payments older than the
 * retention period (default 90 days). Screenshots of payments still pending
 * review are kept. The payment row itself is never deleted.
 */
export async function purgeOldReceiptScreenshots(now = new Date()): Promise<number> {
  const settings = await getSettings();
  const days = settings.receiptRetentionDays ?? 90;
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const due = db.select({ id: paymentsTable.id, screenshotPath: paymentsTable.screenshotPath })
    .from(paymentsTable)
    .where(and(
      isNotNull(paymentsTable.screenshotPath),
      eq(paymentsTable.verified, true),
      lt(paymentsTable.createdAt, cutoff),
    ))
    .all();

  const dir = getPrivateReceiptsDir();
  let removed = 0;
  for (const p of due) {
    const name = path.basename(p.screenshotPath || '');
    if (name && /^[a-zA-Z0-9._-]+$/.test(name)) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
    db.update(paymentsTable).set({ screenshotPath: null }).where(eq(paymentsTable.id, p.id)).run();
    removed++;
  }
  return removed;
}
