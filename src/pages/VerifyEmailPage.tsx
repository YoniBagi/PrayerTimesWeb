import { useEffect, useState, type FormEvent } from 'react';
import loginStyles from './LoginPage.module.css';
import styles from './VerifyEmailPage.module.css';
import { Icon } from '../components/Icon';
import { IconBadge } from '../components/IconBadge';
import { TactileButton } from '../components/TactileButton';
import { useAuth } from '../auth/AuthContext';
import { authErrorMessage, fieldErrorMessage } from '../auth/messages';
import {
  emailCorrectionShowsNeutralNotice,
  type EmailCorrectionFieldError,
} from '../auth/emailCorrection';
import { remainingCooldownSeconds } from '../auth/verification';
import { strings } from '../strings/he';

export function VerifyEmailPage() {
  const auth = useAuth();
  const [correcting, setCorrecting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const email = auth.session.kind === 'pendingVerification' ? auth.session.email : null;
  const remaining = remainingCooldownSeconds(auth.verificationCooldownStartedAt, now);
  const idle = auth.verificationBusy === 'idle' && !signingOut;

  useEffect(() => {
    setNow(Date.now());
  }, [auth.verificationCooldownStartedAt]);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [remaining]);

  if (correcting) {
    return (
      <CorrectEmailPage
        currentEmail={email ?? ''}
        onBack={() => {
          auth.clearVerificationError();
          setCorrecting(false);
        }}
        onSaved={() => setCorrecting(false)}
      />
    );
  }

  const banner =
    auth.verificationError === 'notVerified'
      ? strings.auth_verify_not_yet
      : auth.verificationError
        ? authErrorMessage(auth.verificationError)
        : null;

  async function onSignOut() {
    if (!idle) return;
    setSigningOut(true);
    try {
      await auth.signOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className={loginStyles.page}>
      <div className={loginStyles.column}>
        <div className={`${loginStyles.scroll} ${styles.verifyScroll}`}>
          <div className={loginStyles.topSpacer} />
          <IconBadge icon="mail" size={72} iconSize={36} shape="circle" />
          <h1 className={loginStyles.title}>{strings.auth_verify_title}</h1>
          <p className={styles.body}>
            {strings.auth_verify_sent_before}
            <span className={styles.ltrEmail} dir="ltr">{email}</span>
            {strings.auth_verify_sent_after}
          </p>
          {emailCorrectionShowsNeutralNotice(auth.pendingEmail) && (
            <p className={styles.body}>{strings.auth_verify_correction_if_available}</p>
          )}

          {banner && (
            <div className={`${loginStyles.banner} ${loginStyles.bannerError}`} role="status">
              <Icon name="error" size={20} />
              <span>{banner}</span>
            </div>
          )}

          <div className={styles.primary}>
            <TactileButton
              className={loginStyles.primaryBtn}
              onClick={() => void auth.reloadVerification(true)}
              disabled={!idle}
            >
              {auth.verificationBusy === 'check' ? (
                <span className={`${loginStyles.spinner} ${loginStyles.spinnerOnPrimary}`} aria-hidden="true" />
              ) : (
                strings.auth_verify_confirmed
              )}
            </TactileButton>
          </div>

          <button
            type="button"
            className={loginStyles.textBtn}
            onClick={() => void auth.resendVerification()}
            disabled={!idle || remaining > 0}
          >
            {auth.verificationBusy === 'resend' ? (
              <span className={loginStyles.spinner} aria-hidden="true" />
            ) : remaining > 0 ? (
              strings.auth_resend_wait(remaining)
            ) : (
              strings.auth_resend
            )}
          </button>
          <button
            type="button"
            className={loginStyles.textBtn}
            onClick={() => {
              if (!idle) return;
              auth.clearVerificationError();
              setCorrecting(true);
            }}
            disabled={!idle}
          >
            {strings.auth_verify_fix_email}
          </button>
          <button
            type="button"
            className={loginStyles.textBtn}
            onClick={() => void onSignOut()}
            disabled={!idle}
          >
            {signingOut ? (
              <span className={loginStyles.spinner} aria-hidden="true" />
            ) : (
              strings.auth_sign_out
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function CorrectEmailPage({
  currentEmail,
  onBack,
  onSaved,
}: {
  currentEmail: string;
  onBack: () => void;
  onSaved: () => void;
}) {
  const auth = useAuth();
  const [email, setEmail] = useState(currentEmail);
  const [emailError, setEmailError] = useState<EmailCorrectionFieldError | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const idle = auth.verificationBusy === 'idle';

  async function onSave(event?: FormEvent) {
    event?.preventDefault();
    if (!idle) return;
    setEmailError(null);
    setBannerError(null);
    const result = await auth.correctEmail(email);
    if (result.kind === 'sent') {
      onSaved();
      return;
    }
    if (result.kind === 'field') {
      setEmailError(result.error);
      return;
    }
    setBannerError(authErrorMessage(result.error));
  }

  return (
    <div className={loginStyles.page}>
      <div className={loginStyles.column}>
        <div className={loginStyles.scroll}>
          <button
            type="button"
            className={loginStyles.back}
            onClick={onBack}
            aria-label={strings.cd_back}
            disabled={!idle}
          >
            <Icon name="arrow_forward" size={24} />
          </button>

          <h1 className={loginStyles.title}>{strings.auth_correct_email_title}</h1>

          {bannerError && (
            <div className={`${loginStyles.banner} ${loginStyles.bannerError}`} role="status">
              <Icon name="error" size={20} />
              <span>{bannerError}</span>
            </div>
          )}

          <form className={`${loginStyles.form} ${styles.correctForm}`} onSubmit={event => void onSave(event)} noValidate>
            <div className={`${loginStyles.field} ${emailError ? loginStyles.fieldInvalid : ''}`}>
              <div className={`${loginStyles.inputWrap} ${emailError ? loginStyles.inputWrapError : ''}`}>
                <input
                  id="correct-email"
                  className={`${loginStyles.input} ${styles.correctInput}`}
                  type="email"
                  autoComplete="email"
                  value={email}
                  disabled={!idle}
                  dir="ltr"
                  placeholder=" "
                  onChange={event => {
                    setEmail(event.target.value);
                    setEmailError(null);
                    setBannerError(null);
                  }}
                />
                <label className={loginStyles.label} htmlFor="correct-email">
                  {strings.auth_email}
                </label>
              </div>
              {emailError && <p className={loginStyles.fieldError}>{fieldErrorMessage(emailError)}</p>}
            </div>

            <div className={loginStyles.primary}>
              <TactileButton
                className={loginStyles.primaryBtn}
                onClick={() => void onSave()}
                disabled={!idle}
              >
                {auth.verificationBusy === 'save' ? (
                  <span className={`${loginStyles.spinner} ${loginStyles.spinnerOnPrimary}`} aria-hidden="true" />
                ) : (
                  strings.auth_correct_email_save
                )}
              </TactileButton>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default VerifyEmailPage;
