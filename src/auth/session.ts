/**
 * Who is allowed into the site right now.
 * A Firebase user is restored by the SDK. Guest lives only in sessionStorage.
 */

export type SessionKind = 'signedIn' | 'guest' | 'signedOut';

export type Session =
  | { kind: 'resolving' }
  | { kind: 'signedOut' }
  | { kind: 'guest' }
  | { kind: 'signedIn'; email: string | null; displayName: string | null };

/** Firebase identity wins over a guest visit. */
export function resolveSessionKind(hasFirebaseUser: boolean, isGuest: boolean): SessionKind {
  if (hasFirebaseUser) return 'signedIn';
  if (isGuest) return 'guest';
  return 'signedOut';
}

export function sessionOf(
  hasFirebaseUser: boolean,
  isGuest: boolean,
  email: string | null,
  displayName: string | null,
): Session {
  switch (resolveSessionKind(hasFirebaseUser, isGuest)) {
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
