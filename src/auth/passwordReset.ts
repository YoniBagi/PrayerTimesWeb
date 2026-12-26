/**
 * Password-reset outcomes. A missing account is reported as sent so the screen
 * does not reveal whether the address is registered.
 */

import type { AuthError } from './errors.ts';
import { authErrorOfCode } from './errors.ts';

export type PasswordResetResult = 'sent' | AuthError;

const USER_NOT_FOUND_CODES = new Set([
  'auth/user-not-found',
  'ERROR_USER_NOT_FOUND',
]);

export function passwordResetResultOf(code: string | null | undefined): PasswordResetResult {
  if (!code) return 'sent';
  if (USER_NOT_FOUND_CODES.has(code)) return 'sent';
  return authErrorOfCode(code);
}

export function passwordResetShowsSuccess(result: PasswordResetResult): boolean {
  return result === 'sent';
}

/** Cooldown starts only after a send that the screen treats as success. */
export function passwordResetStartsCooldown(result: PasswordResetResult): boolean {
  return result === 'sent';
}
