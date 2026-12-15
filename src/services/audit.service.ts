import { db } from '../db';
import { auditLogTable } from '../db/schema';

export function logAudit(
  actor: string,
  action: string,
  entity: string,
  entityId?: number | null
): void {
  try {
    db.insert(auditLogTable).values({
      actor,
      action,
      entity,
      entityId: entityId ?? null,
      at: new Date(),
    }).run();
  } catch (err) {
    console.warn('[Audit] Failed to write audit log entry:', action, entity);
  }
}
