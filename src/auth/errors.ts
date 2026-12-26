/**
 * Maps Firebase Auth error codes to the same screen messages as Android.
 * Android-only "no Google account on this device" is omitted on the web.
 */

export type AuthError =
  | 'invalidCredentials'
  | 'emailInUse'
  | 'weakPassword'
  | 'invalidEmail'
  | 'network'
  | 'tooManyRequests'
  | 'recentLogin'
  | 'generic';

const INVALID_CREDENTIAL_CODES = new Set([
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/user-disabled',
  'ERROR_INVALID_CREDENTIAL',
  'ERROR_WRONG_PASSWORD',
  'ERROR_USER_NOT_FOUND',
  'ERROR_USER_DISABLED',
]);

const EMAIL_IN_USE_CODES = new Set([
  'auth/email-already-in-use',
  'auth/account-exists-with-different-credential',
  'ERROR_EMAIL_ALREADY_IN_USE',
  'ERROR_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL',
]);

/** Maps a Firebase Auth error code to a screen error. Unknown codes are generic. */
export function authErrorOfCode(code: string | null | undefined): AuthError {
  if (!code) return 'generic';
  if (INVALID_CREDENTIAL_CODES.has(code)) return 'invalidCredentials';
  if (EMAIL_IN_USE_CODES.has(code)) return 'emailInUse';
  if (code === 'auth/weak-password' || code === 'ERROR_WEAK_PASSWORD') return 'weakPassword';
  if (code === 'auth/invalid-email' || code === 'ERROR_INVALID_EMAIL') return 'invalidEmail';
  if (code === 'auth/network-request-failed' || code === 'ERROR_NETWORK_REQUEST_FAILED') return 'network';
  if (code === 'auth/too-many-requests' || code === 'ERROR_TOO_MANY_REQUESTS') return 'tooManyRequests';
  if (code === 'auth/requires-recent-login' || code === 'ERROR_REQUIRES_RECENT_LOGIN') return 'recentLogin';
  return 'generic';
}

export function isGooglePopupCancelled(code: string | null | undefined): boolean {
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
}

export function isGooglePopupBlocked(code: string | null | undefined): boolean {
  return code === 'auth/popup-blocked';
}

export function authErrorCodeOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return null;
}
