/**
 * Email correction uses verifyBeforeUpdateEmail so the request works whether
 * or not email enumeration protection is on. The account email stays unchanged
 * until the user opens the link sent to the new address.
 */

import type { AuthError } from './errors.ts';
import { authErrorCodeOf, authErrorOfCode } from './errors.ts';
import { emailErrorOf, type FieldError } from './validation.ts';

export type EmailCorrectionFieldError = FieldError | 'emailInUse';

export type EmailCorrectionResult =
  | { kind: 'sent'; pendingEmail: string }
  | { kind: 'field'; error: EmailCorrectionFieldError }
  | { kind: 'banner'; error: AuthError };

const EMAIL_IN_USE_CODES = new Set([
  'auth/email-already-in-use',
  'ERROR_EMAIL_ALREADY_IN_USE',
]);

const RECENT_LOGIN_CODES = new Set([
  'auth/requires-recent-login',
  'ERROR_REQUIRES_RECENT_LOGIN',
]);

export function emailCorrectionFieldErrorOf(email: string): EmailCorrectionFieldError | null {
  return emailErrorOf(email);
}

export function emailCorrectionResultOfCode(
  email: string,
  code: string | null | undefined,
): EmailCorrectionResult {
  if (!code) return { kind: 'sent', pendingEmail: email.trim() };
  if (EMAIL_IN_USE_CODES.has(code)) return { kind: 'field', error: 'emailInUse' };
  if (code === 'auth/invalid-email' || code === 'ERROR_INVALID_EMAIL') {
    return { kind: 'field', error: 'invalidEmail' };
  }
  if (RECENT_LOGIN_CODES.has(code)) return { kind: 'banner', error: 'recentLogin' };
  return { kind: 'banner', error: authErrorOfCode(code) };
}

export function emailCorrectionResultOfError(email: string, error: unknown): EmailCorrectionResult {
  return emailCorrectionResultOfCode(email, authErrorCodeOf(error));
}

/**
 * After a correction request, resend must target the pending address.
 * sendEmailVerification would still go to the old Firebase email.
 */
export function verificationResendTarget(
  pendingEmail: string | null,
): { kind: 'verifyBeforeUpdateEmail'; email: string } | { kind: 'sendEmailVerification' } {
  if (pendingEmail && pendingEmail.trim() !== '') {
    return { kind: 'verifyBeforeUpdateEmail', email: pendingEmail.trim() };
  }
  return { kind: 'sendEmailVerification' };
}

/**
 * A successful verifyBeforeUpdateEmail call is not proof that mail was sent.
 * Enumeration protection can accept a registered address without sending.
 */
export function emailCorrectionShowsNeutralNotice(pendingEmail: string | null): boolean {
  return Boolean(pendingEmail && pendingEmail.trim() !== '');
}

export function emailCorrectionReturnsToVerification(result: EmailCorrectionResult): boolean {
  return result.kind === 'sent';
}
