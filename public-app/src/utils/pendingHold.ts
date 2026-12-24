// The unpaid hold survives a reload, so switching to a banking app does not lose it.
export interface PendingHold {
  sessionId: number;
  holdSecret: string;
  holdExpiresAt: string;
  clientPublicId: string;
  clientName: string;
  clientPhone: string;
  feeEtb: number;
  startUtc: string;
  durationMin: number;
}

const KEY = 'pending_hold';

export function loadPendingHold(startUtc?: string): PendingHold | null {
  try {
    const hold = JSON.parse(sessionStorage.getItem(KEY) || 'null') as PendingHold | null;
    return hold && (!startUtc || hold.startUtc === startUtc) ? hold : null;
  } catch {
    return null;
  }
}

export function savePendingHold(hold: PendingHold): void {
  sessionStorage.setItem(KEY, JSON.stringify(hold));
}

export function clearPendingHold(): void {
  sessionStorage.removeItem(KEY);
}
