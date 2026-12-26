/**
 * Who is allowed into the site right now.
 * A Firebase user is restored by the SDK. Guest lives only in sessionStorage.
 */

export type SessionKind = 'signedIn' | 'guest' | 'signedOut' | 'pendingVerification';

export type Session =
  | { kind: 'resolving' }
  | { kind: 'signedOut' }
  | { kind: 'guest' }
  | { kind: 'pendingVerification'; email: string | null; uid: string }
  | { kind: 'signedIn'; email: string | null; displayName: string | null };

/**
 * Firebase identity wins over a guest visit. A gated unverified password user
 * stays in pendingVerification and is not treated as signed in.
 */
export function resolveSessionKind(
  hasFirebaseUser: boolean,
  isGuest: boolean,
  pendingVerification = false,
): SessionKind {
  if (hasFirebaseUser && pendingVerification) return 'pendingVerification';
  if (hasFirebaseUser) return 'signedIn';
  if (isGuest) return 'guest';
  return 'signedOut';
}

export function sessionOf(
  hasFirebaseUser: boolean,
  isGuest: boolean,
  email: string | null,
  displayName: string | null,
  pendingVerification = false,
  uid: string | null = null,
): Session {
  switch (resolveSessionKind(hasFirebaseUser, isGuest, pendingVerification)) {
    case 'pendingVerification':
      return { kind: 'pendingVerification', email, uid: uid ?? '' };
    case 'signedIn':
      return { kind: 'signedIn', email, displayName };
    case 'guest':
      return { kind: 'guest' };
    case 'signedOut':
      return { kind: 'signedOut' };
  }
}

export const GUEST_STORAGE_KEY = 'sorek-guest';

export function readGuestFlag(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(GUEST_STORAGE_KEY) === '1';
}

export function writeGuestFlag(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  isGuest: boolean,
): void {
  if (isGuest) storage.setItem(GUEST_STORAGE_KEY, '1');
  else storage.removeItem(GUEST_STORAGE_KEY);
}
