import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';
import {
  authErrorCodeOf,
  authErrorOfCode,
  isGooglePopupBlocked,
  isGooglePopupCancelled,
  type AuthError,
} from './errors';
import {
  readGuestFlag,
  sessionOf,
  writeGuestFlag,
  type Session,
} from './session';

export type BusyAction = 'idle' | 'google' | 'email' | 'reset';

interface AuthContextValue {
  session: Session;
  requestingLogin: boolean;
  redirectError: AuthError | null;
  continueAsGuest: () => void;
  requestLogin: () => void;
  dismissLogin: () => void;
  signOut: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<AuthError | null>;
  createAccount: (email: string, password: string) => Promise<AuthError | null>;
  sendPasswordReset: (email: string) => Promise<AuthError | 'sent'>;
  /**
   * Starts Google sign-in. Must be invoked directly from the click handler
   * so the popup call happens before any await.
   */
  signInWithGoogle: () => Promise<AuthError | 'cancelled' | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const googleProvider = new GoogleAuthProvider();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState(() =>
    typeof sessionStorage === 'undefined' ? false : readGuestFlag(sessionStorage),
  );
  const [requestingLogin, setRequestingLogin] = useState(false);
  const [redirectError, setRedirectError] = useState<AuthError | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, next => {
      setUser(next);
      setFirebaseReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let cancelled = false;
    getRedirectResult(auth)
      .then(result => {
        if (cancelled || !result) return;
        writeGuestFlag(sessionStorage, false);
        setIsGuest(false);
        setRequestingLogin(false);
      })
      .catch(error => {
        if (cancelled) return;
        const code = authErrorCodeOf(error);
        if (isGooglePopupCancelled(code)) return;
        setRedirectError(authErrorOfCode(code));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const session: Session = useMemo(() => {
    if (!firebaseReady) return { kind: 'resolving' };
    return sessionOf(user !== null, isGuest, user?.email ?? null, user?.displayName ?? null);
  }, [firebaseReady, user, isGuest]);

  useEffect(() => {
    if (session.kind === 'signedIn') setRequestingLogin(false);
  }, [session.kind]);

  const continueAsGuest = useCallback(() => {
    writeGuestFlag(sessionStorage, true);
    setIsGuest(true);
    setRequestingLogin(false);
    setRedirectError(null);
  }, []);

  const requestLogin = useCallback(() => {
    setRequestingLogin(true);
  }, []);

  const dismissLogin = useCallback(() => {
    setRequestingLogin(false);
  }, []);

  const signOut = useCallback(async () => {
    writeGuestFlag(sessionStorage, false);
    setIsGuest(false);
    setRequestingLogin(false);
    await firebaseSignOut(auth);
  }, []);

  const clearGuestAfterAuth = useCallback(() => {
    writeGuestFlag(sessionStorage, false);
    setIsGuest(false);
    setRequestingLogin(false);
    setRedirectError(null);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      clearGuestAfterAuth();
      return null;
    } catch (error) {
      return authErrorOfCode(authErrorCodeOf(error));
    }
  }, [clearGuestAfterAuth]);

  const createAccount = useCallback(async (email: string, password: string) => {
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      clearGuestAfterAuth();
      return null;
    } catch (error) {
      return authErrorOfCode(authErrorCodeOf(error));
    }
  }, [clearGuestAfterAuth]);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return 'sent' as const;
    } catch (error) {
      return authErrorOfCode(authErrorCodeOf(error));
    }
  }, []);

  const signInWithGoogle = useCallback(() => {
    // Popup must start in the same turn as the click, before any await.
    const popup = signInWithPopup(auth, googleProvider);
    return popup
      .then(() => {
        clearGuestAfterAuth();
        return null;
      })
      .catch(async error => {
        const code = authErrorCodeOf(error);
        if (isGooglePopupCancelled(code)) return 'cancelled' as const;
        if (isGooglePopupBlocked(code)) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return null;
          } catch (redirectError) {
            return authErrorOfCode(authErrorCodeOf(redirectError));
          }
        }
        return authErrorOfCode(code);
      });
  }, [clearGuestAfterAuth]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      requestingLogin,
      redirectError,
      continueAsGuest,
      requestLogin,
      dismissLogin,
      signOut,
      signInWithEmail,
      createAccount,
      sendPasswordReset,
      signInWithGoogle,
    }),
    [
      session,
      requestingLogin,
      redirectError,
      continueAsGuest,
      requestLogin,
      dismissLogin,
      signOut,
      signInWithEmail,
      createAccount,
      sendPasswordReset,
      signInWithGoogle,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
