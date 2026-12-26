/**
 * Email verification gate and resend cooldown.
 * The cutoff is a single constant shared with the Android app. It is not stored
 * in RTDB and it is not a custom claim.
 *
 * The release PR to main must set EMAIL_VERIFICATION_CUTOFF to the actual
 * production release time. This value lets reviewers test a newly registered
 * account as gated: accounts created on or after 2026-12-26T00:00:00Z.
 */

export const EMAIL_VERIFICATION_CUTOFF = '2026-12-26T00:00:00Z';

export const EMAIL_VERIFICATION_CUTOFF_MS = Date.parse(EMAIL_VERIFICATION_CUTOFF);

/** Approved wait before "שלח שוב" is available again. */
export const RESEND_COOLDOWN_SECONDS = 60;

export const PENDING_EMAIL_STORAGE_PREFIX = 'sorek-pending-email:';

export interface VerificationUser {
  emailVerified: boolean;
  providerIds: readonly string[];
  creationTime: string | null | undefined;
}

/**
 * Block only a password account that is unverified and was created at or after
 * the cutoff. Google accounts, including a linked Google provider, skip this
 * gate. An older unverified email account enters as it does today.
 */
export function needsEmailVerification(user: VerificationUser): boolean {
  if (user.emailVerified) return false;
  if (user.providerIds.includes('google.com')) return false;
  if (!user.providerIds.includes('password')) return false;
  if (!user.creationTime) return false;
  const created = Date.parse(user.creationTime);
  if (!Number.isFinite(created)) return false;
  return created >= EMAIL_VERIFICATION_CUTOFF_MS;
}

/** Prefer the locally kept pending address until Firebase updates the account. */
export function displayEmail(accountEmail: string | null, pendingEmail: string | null): string | null {
  if (pendingEmail && pendingEmail.trim() !== '') return pendingEmail;
  return accountEmail;
}

export function remainingCooldownSeconds(startedAtMs: number | null, nowMs: number): number {
  if (startedAtMs === null) return 0;
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const remaining = RESEND_COOLDOWN_SECONDS - elapsedSeconds;
  return remaining > 0 ? remaining : 0;
}

export function pendingEmailKey(uid: string): string {
  return `${PENDING_EMAIL_STORAGE_PREFIX}${uid}`;
}

export function readPendingEmail(
  storage: Pick<Storage, 'getItem'>,
  uid: string,
): string | null {
  const value = storage.getItem(pendingEmailKey(uid));
  if (!value || value.trim() === '') return null;
  return value;
}

export function writePendingEmail(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  uid: string,
  email: string | null,
): void {
  const key = pendingEmailKey(uid);
  if (email && email.trim() !== '') storage.setItem(key, email.trim());
  else storage.removeItem(key);
}

/**
 * After reload, a verified user leaves the gate. An unverified gated user stays.
 */
export function verificationCheckOutcome(user: VerificationUser): 'verified' | 'pending' {
  return needsEmailVerification(user) ? 'pending' : 'verified';
}
