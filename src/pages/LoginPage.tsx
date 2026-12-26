import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import styles from './LoginPage.module.css';
import { BrandMark } from '../components/BrandMark';
import { Icon } from '../components/Icon';
import { TactileButton } from '../components/TactileButton';
import { useAuth, type BusyAction } from '../auth/AuthContext';
import { authErrorMessage, fieldErrorMessage } from '../auth/messages';
import type { AuthError } from '../auth/errors';
import {
  emailErrorOf,
  hasFieldErrors,
  validateAuthForm,
  type AuthMode,
  type FieldError,
} from '../auth/validation';
import { remainingCooldownSeconds } from '../auth/verification';
import { strings } from '../strings/he';

interface LoginPageProps {
  onBack?: () => void;
}

export function AuthResolvingScreen() {
  return (
    <div className={styles.resolving} aria-busy="true">
      <BrandMark size={72} />
    </div>
  );
}

export function LoginPage({ onBack }: LoginPageProps) {
  const auth = useAuth();
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailError, setEmailError] = useState<FieldError | null>(null);
  const [passwordError, setPasswordError] = useState<FieldError | null>(null);
  const [confirmError, setConfirmError] = useState<FieldError | null>(null);
  const [bannerError, setBannerError] = useState<AuthError | null>(auth.redirectError);
  const [resetSent, setResetSent] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCooldownStartedAt, setResetCooldownStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<BusyAction>('idle');
  const [passwordVisible, setPasswordVisible] = useState(false);

  const idle = busy === 'idle';
  const creating = mode === 'create';
  const resetRemaining = remainingCooldownSeconds(resetCooldownStartedAt, now);

  useEffect(() => {
    setNow(Date.now());
  }, [resetCooldownStartedAt]);

  useEffect(() => {
    if (resetRemaining <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [resetRemaining]);

  useEffect(() => {
    if (auth.redirectError) setBannerError(auth.redirectError);
  }, [auth.redirectError]);

  function clearMessages() {
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setBannerError(null);
    setResetSent(false);
    setResetEmail('');
  }

  function onToggleMode() {
    if (!idle) return;
    setMode(creating ? 'signIn' : 'create');
    setConfirmPassword('');
    clearMessages();
  }

  async function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (!idle) return;
    const errors = validateAuthForm(mode, email, password, confirmPassword);
    setEmailError(errors.emailError);
    setPasswordError(errors.passwordError);
    setConfirmError(errors.confirmError);
    setBannerError(null);
    setResetSent(false);
    if (hasFieldErrors(errors)) return;

    setBusy('email');
    const trimmed = email.trim();
    const result = creating
      ? await auth.createAccount(trimmed, password)
      : await auth.signInWithEmail(trimmed, password);
    setBusy('idle');
    if (result) setBannerError(result);
  }

  function onGoogle() {
    if (!idle) return;
    setBusy('google');
    setBannerError(null);
    setResetSent(false);
    // signInWithGoogle starts the popup before any await.
    void auth.signInWithGoogle().then(result => {
      setBusy('idle');
      if (result && result !== 'cancelled') setBannerError(result);
    });
  }

  async function onForgotPassword() {
    if (!idle || resetRemaining > 0) return;
    const nextEmailError = emailErrorOf(email);
    setEmailError(nextEmailError);
    setResetSent(false);
    if (nextEmailError) return;
    setBusy('reset');
    setBannerError(null);
    const trimmed = email.trim();
    const result = await auth.sendPasswordReset(trimmed);
    setBusy('idle');
    if (result === 'sent') {
      setResetSent(true);
      setResetEmail(trimmed);
      setResetCooldownStartedAt(Date.now());
      setNow(Date.now());
    } else {
      setBannerError(result);
    }
  }

  return (
    <div className={`${styles.page} ${onBack ? styles.overlay : ''}`}>
      <div className={styles.column}>
        <div className={styles.scroll}>
          {onBack ? (
            <button
              type="button"
              className={styles.back}
              onClick={onBack}
              aria-label={strings.cd_back}
              disabled={!idle}
            >
              <Icon name="arrow_forward" size={24} />
            </button>
          ) : (
            <div className={styles.topSpacer} />
          )}

          <BrandMark size={76} />
          <h1 className={styles.title}>{strings.app_name}</h1>
          <p className={styles.subtitle}>{strings.auth_subtitle}</p>

          {bannerError && (
            <div className={`${styles.banner} ${styles.bannerError}`} role="status">
              <Icon name="error" size={20} />
              <span>{authErrorMessage(bannerError)}</span>
            </div>
          )}
          {resetSent && (
            <div className={`${styles.banner} ${styles.bannerSuccess}`} role="status">
              <Icon name="check_circle" size={20} />
              <span className={styles.bannerBody}>
                <span>{strings.auth_reset_sent}</span>
                <span className={styles.resetEmail} dir="ltr">{resetEmail}</span>
              </span>
            </div>
          )}

          <button
            type="button"
            className={styles.google}
            onClick={onGoogle}
            disabled={!idle}
          >
            {busy === 'google' ? (
              <span className={styles.spinner} aria-hidden="true" />
            ) : (
              <>
                <GoogleMark />
                <span>{strings.auth_google}</span>
              </>
            )}
          </button>

          <div className={styles.divider} role="separator">
            <span className={styles.dividerLine} />
            <span>{strings.auth_or}</span>
            <span className={styles.dividerLine} />
          </div>

          <form className={styles.form} onSubmit={onSubmit} noValidate>
            <AuthField
              id="auth-email"
              label={strings.auth_email}
              type="email"
              autoComplete="email"
              value={email}
              error={emailError}
              disabled={!idle}
              onChange={value => {
                setEmail(value);
                setEmailError(null);
                setBannerError(null);
                setResetSent(false);
              }}
            />
            <AuthField
              id="auth-password"
              label={strings.auth_password}
              type={passwordVisible ? 'text' : 'password'}
              autoComplete={creating ? 'new-password' : 'current-password'}
              value={password}
              error={passwordError}
              disabled={!idle}
              onChange={value => {
                setPassword(value);
                setPasswordError(null);
                setConfirmError(null);
                setBannerError(null);
              }}
              trailing={
                <button
                  type="button"
                  className={styles.eye}
                  onClick={() => setPasswordVisible(visible => !visible)}
                  aria-label={passwordVisible ? strings.auth_hide_password : strings.auth_show_password}
                  disabled={!idle}
                >
                  <Icon name={passwordVisible ? 'visibility_off' : 'visibility'} size={22} />
                </button>
              }
            />
            {creating && (
              <AuthField
                id="auth-confirm"
                label={strings.auth_confirm_password}
                type={passwordVisible ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                error={confirmError}
                disabled={!idle}
                onChange={value => {
                  setConfirmPassword(value);
                  setConfirmError(null);
                  setBannerError(null);
                }}
              />
            )}

            <div className={styles.primary}>
              <TactileButton className={styles.primaryBtn} onClick={() => void onSubmit()} disabled={!idle}>
                {busy === 'email' ? (
                  <span className={`${styles.spinner} ${styles.spinnerOnPrimary}`} aria-hidden="true" />
                ) : creating ? (
                  strings.auth_create_account
                ) : (
                  strings.auth_sign_in
                )}
              </TactileButton>
            </div>
          </form>

          <button type="button" className={styles.textBtn} onClick={onToggleMode} disabled={!idle}>
            {creating ? strings.auth_toggle_to_sign_in : strings.auth_toggle_to_create}
          </button>
          {!creating && (
            <button
              type="button"
              className={styles.textBtn}
              onClick={() => void onForgotPassword()}
              disabled={!idle || resetRemaining > 0}
            >
              {busy === 'reset' ? (
                <span className={styles.spinner} aria-hidden="true" />
              ) : resetRemaining > 0 ? (
                strings.auth_resend_wait(resetRemaining)
              ) : resetSent ? (
                strings.auth_resend
              ) : (
                strings.auth_forgot_password
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          className={`${styles.textBtn} ${styles.guest}`}
          onClick={auth.continueAsGuest}
          disabled={!idle}
        >
          {strings.auth_guest}
        </button>
      </div>
    </div>
  );
}

function AuthField({
  id,
  label,
  type,
  autoComplete,
  value,
  error,
  disabled,
  onChange,
  trailing,
}: {
  id: string;
  label: string;
  type: string;
  autoComplete: string;
  value: string;
  error: FieldError | null;
  disabled: boolean;
  onChange: (value: string) => void;
  trailing?: ReactNode;
}) {
  return (
    <div className={`${styles.field} ${error ? styles.fieldInvalid : ''}`}>
      <div className={`${styles.inputWrap} ${error ? styles.inputWrapError : ''}`}>
        <input
          id={id}
          className={`${styles.input} ${trailing ? styles.inputWithToggle : ''}`}
          type={type}
          autoComplete={autoComplete}
          value={value}
          disabled={disabled}
          dir="ltr"
          placeholder=" "
          onChange={event => onChange(event.target.value)}
        />
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        {trailing}
      </div>
      {error && <p className={styles.fieldError}>{fieldErrorMessage(error)}</p>}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
      <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
      <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z" />
      <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z" />
    </svg>
  );
}

export default LoginPage;
