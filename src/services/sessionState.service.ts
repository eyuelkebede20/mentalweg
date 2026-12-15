export type SessionStatus =
  | 'held'
  | 'awaiting_payment'
  | 'confirmed'
  | 'attended'
  | 'no_show'
  | 'cancelled'
  | 'expired'
  | 'needs_review';

const ALLOWED_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  held: ['awaiting_payment', 'confirmed', 'needs_review', 'expired', 'cancelled'],
  awaiting_payment: ['awaiting_payment', 'confirmed', 'needs_review', 'expired', 'cancelled'],
  needs_review: ['confirmed', 'awaiting_payment', 'cancelled'],
  confirmed: ['confirmed', 'attended', 'no_show', 'cancelled'],
  attended: ['attended', 'confirmed', 'no_show'],
  no_show: ['no_show', 'confirmed', 'attended', 'cancelled'],
  cancelled: ['cancelled', 'confirmed'],
  expired: ['expired'],
};

export const VALID_SESSION_STATUSES = Object.keys(ALLOWED_TRANSITIONS) as SessionStatus[];

export function isValidSessionStatus(status: string): status is SessionStatus {
  return VALID_SESSION_STATUSES.includes(status as SessionStatus);
}

export function canTransitionSession(from: string, to: string): boolean {
  if (!isValidSessionStatus(from) || !isValidSessionStatus(to)) return false;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidSessionTransition(from: string, to: string): void {
  if (!canTransitionSession(from, to)) {
    throw new Error(`Invalid session status transition from "${from}" to "${to}".`);
  }
}
