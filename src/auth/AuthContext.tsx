import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  verifyBeforeUpdateEmail,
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
  emailCorrectionFieldErrorOf,
  emailCorrectionResultOfError,
  verificationResendTarget,
  type EmailCorrectionResult,
} from './emailCorrection';
import { passwordResetResultOf, type PasswordResetResult } from './passwordReset';
import {
  readGuestFlag,
  sessionOf,
  writeGuestFlag,
  type Session,
} from './session';
import {
  displayEmail,
  needsEmailVerification,
  readPendingEmail,
  verificationCheckOutcome,
  writePendingEmail,
} from './verification';

export type BusyAction = 'idle' | 'google' | 'email' | 'reset';
export type VerificationBusy = 'idle' | 'check' | 'resend' | 'save' | 'signOut';

interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  providerIds: string[];
  creationTime: string | null;
}

interface AuthContextValue {
  session: Session;
  requestingLogin: boolean;
  redirectError: AuthError | null;
  verificationError: AuthError | 'notVerified' | null;
  verificationBusy: VerificationBusy;
  verificationCooldownStartedAt: number | null;
  pendingEmail: string | null;
  continueAsGuest: () => void;
  requestLogin: () => void;
  dismissLogin: () => void;
  signOut: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<AuthError | null>;
  createAccount: (email: string, password: string) => Promise<AuthError | null>;
  sendPasswordReset: (email: string) => Promise<PasswordResetResult>;
  /**
   * Starts Google sign-in. Must be invoked directly from the click handler
   * so the popup call happens before any await.
   */
  signInWithGoogle: () => Promise<AuthError | 'cancelled' | null>;
  reloadVerification: (fromUserAction: boolean) => Promise<void>;
  resendVerification: () => Promise<void>;
  correctEmail: (email: string) => Promise<EmailCorrectionResult>;
  clearVerificationError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const googleProvider = new GoogleAuthProvider();

function snapshotOf(user: User | null): SessionUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
    providerIds: user.providerData.map(provider => provider.providerId),
    creationTime: user.metadata.creationTime ?? null,
  };
}

function setHebrewEmailLanguage(): void {
  auth.languageCode = 'he';
}

function pendingEmailOf(user: SessionUser | null): string | null {
  if (!user || typeof localStorage === 'undefined') return null;
  return readPendingEmail(localStorage, user.uid);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isGuest, setIsGuest] = useState(() =>
    typeof sessionStorage === 'undefined' ? false : readGuestFlag(sessionStorage),
  );
  const [requestingLogin, setRequestingLogin] = useState(false);
  const [redirectError, setRedirectError] = useState<AuthError | null>(null);
  const [verificationError, setVerificationError] = useState<AuthError | 'notVerified' | null>(null);
  const [verificationBusy, setVerificationBusy] = useState<VerificationBusy>('idle');
  const [verificationCooldownStartedAt, setVerificationCooldownStartedAt] = useState<number | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const reloadInFlight = useRef<Promise<SessionUser | null> | null>(null);

  const applyUser = useCallback((next: User | null) => {
    const snapshot = snapshotOf(next);
    setUser(snapshot);
    if (!snapshot) {
      setPendingEmail(null);
      return;
    }
    if (!needsEmailVerification(snapshot)) {
      if (typeof localStorage !== 'undefined') writePendingEmail(localStorage, snapshot.uid, null);
      setPendingEmail(null);
      return;
    }
    setPendingEmail(pendingEmailOf(snapshot));
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, next => {
      applyUser(next);
      setFirebaseReady(true);
    });
    return unsubscribe;
  }, [applyUser]);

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
    const pending = user !== null && needsEmailVerification(user);
    return sessionOf(
      user !== null,
      isGuest,
      displayEmail(user?.email ?? null, pending ? pendingEmail : null),
      user?.displayName ?? null,
      pending,
      user?.uid ?? null,
    );
  }, [firebaseReady, user, isGuest, pendingEmail]);

  useEffect(() => {
    if (session.kind === 'signedIn') setRequestingLogin(false);
  }, [session.kind]);

  const refreshCurrentUser = useCallback(async () => {
    if (reloadInFlight.current) return reloadInFlight.current;
    const pending = (async () => {
      const current = auth.currentUser;
      if (!current) {
        applyUser(null);
        return null;
      }
      await reload(current);
      applyUser(auth.currentUser);
      return snapshotOf(auth.currentUser);
    })();
    reloadInFlight.current = pending;
    try {
      return await pending;
    } finally {
      if (reloadInFlight.current === pending) reloadInFlight.current = null;
    }
  }, [applyUser]);

  // Check verification on every open, including a restored Firebase session.
  useEffect(() => {
    if (!firebaseReady || !user || !needsEmailVerification(user)) return;
    let cancelled = false;
    void refreshCurrentUser().catch(() => {
      if (!cancelled) {
        // Keep the restored user on the verification screen if reload fails.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseReady, user?.uid]);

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
    setVerificationError(null);
    setVerificationBusy('idle');
    setVerificationCooldownStartedAt(null);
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
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      clearGuestAfterAuth();
      setHebrewEmailLanguage();
      try {
        await sendEmailVerification(credential.user);
        setVerificationError(null);
        setVerificationCooldownStartedAt(Date.now());
      } catch (sendError) {
        setVerificationError(authErrorOfCode(authErrorCodeOf(sendError)));
        setVerificationCooldownStartedAt(null);
      }
      applyUser(auth.currentUser);
      return null;
    } catch (error) {
      return authErrorOfCode(authErrorCodeOf(error));
    }
  }, [applyUser, clearGuestAfterAuth]);

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      setHebrewEmailLanguage();
      await sendPasswordResetEmail(auth, email);
      return 'sent' as const;
    } catch (error) {
      return passwordResetResultOf(authErrorCodeOf(error));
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

  const reloadVerification = useCallback(async (fromUserAction: boolean) => {
    if (fromUserAction) setVerificationBusy('check');
    try {
      const snapshot = await refreshCurrentUser();
      if (!snapshot) return;
      if (verificationCheckOutcome(snapshot) === 'verified') {
        setVerificationError(null);
        return;
      }
      if (fromUserAction) setVerificationError('notVerified');
    } catch (error) {
      if (fromUserAction) setVerificationError(authErrorOfCode(authErrorCodeOf(error)));
    } finally {
      if (fromUserAction) setVerificationBusy('idle');
    }
  }, [refreshCurrentUser]);

  useEffect(() => {
    if (session.kind !== 'pendingVerification') return;
    function onReturn() {
      if (document.visibilityState === 'hidden') return;
      void reloadVerification(false);
    }
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    window.addEventListener('pageshow', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('pageshow', onReturn);
    };
  }, [session.kind, reloadVerification]);

  const resendVerification = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    setVerificationBusy('resend');
    setVerificationError(null);
    try {
      setHebrewEmailLanguage();
      const target = verificationResendTarget(pendingEmail);
      if (target.kind === 'verifyBeforeUpdateEmail') {
        await verifyBeforeUpdateEmail(current, target.email);
      } else {
        await sendEmailVerification(current);
      }
      setVerificationCooldownStartedAt(Date.now());
    } catch (error) {
      setVerificationError(authErrorOfCode(authErrorCodeOf(error)));
    } finally {
      setVerificationBusy('idle');
    }
  }, [pendingEmail]);

  const correctEmail = useCallback(async (email: string): Promise<EmailCorrectionResult> => {
    const fieldError = emailCorrectionFieldErrorOf(email);
    if (fieldError) return { kind: 'field', error: fieldError };
    const current = auth.currentUser;
    if (!current) return { kind: 'banner', error: 'generic' };
    const trimmed = email.trim();
    setVerificationBusy('save');
    setVerificationError(null);
    try {
      setHebrewEmailLanguage();
      await verifyBeforeUpdateEmail(current, trimmed);
      if (typeof localStorage !== 'undefined') writePendingEmail(localStorage, current.uid, trimmed);
      setPendingEmail(trimmed);
      setVerificationCooldownStartedAt(Date.now());
      return { kind: 'sent', pendingEmail: trimmed };
    } catch (error) {
      return emailCorrectionResultOfError(trimmed, error);
    } finally {
      setVerificationBusy('idle');
    }
  }, []);

  const clearVerificationError = useCallback(() => {
    setVerificationError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      requestingLogin,
      redirectError,
      verificationError,
      verificationBusy,
      verificationCooldownStartedAt,
      pendingEmail,
      continueAsGuest,
      requestLogin,
      dismissLogin,
      signOut,
      signInWithEmail,
      createAccount,
      sendPasswordReset,
      signInWithGoogle,
      reloadVerification,
      resendVerification,
      correctEmail,
      clearVerificationError,
    }),
    [
      session,
      requestingLogin,
      redirectError,
      verificationError,
      verificationBusy,
      verificationCooldownStartedAt,
      pendingEmail,
      continueAsGuest,
      requestLogin,
      dismissLogin,
      signOut,
      signInWithEmail,
      createAccount,
      sendPasswordReset,
      signInWithGoogle,
      reloadVerification,
      resendVerification,
      correctEmail,
      clearVerificationError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
