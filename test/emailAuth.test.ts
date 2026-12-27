import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authErrorMessage, fieldErrorMessage } from '../src/auth/messages.ts';
import { authErrorOfCode } from '../src/auth/errors.ts';
import {
  emailCorrectionFieldErrorOf,
  emailCorrectionResultOfCode,
  emailCorrectionReturnsToVerification,
  emailCorrectionShowsNeutralNotice,
  verificationResendTarget,
} from '../src/auth/emailCorrection.ts';
import {
  passwordResetResultOf,
  passwordResetShowsSuccess,
  passwordResetStartsCooldown,
} from '../src/auth/passwordReset.ts';
import { resolveSessionKind, sessionOf } from '../src/auth/session.ts';
import {
  EMAIL_VERIFICATION_CUTOFF,
  RESEND_COOLDOWN_SECONDS,
  displayEmail,
  needsEmailVerification,
  readPendingEmail,
  remainingCooldownSeconds,
  verificationCheckOutcome,
  writePendingEmail,
} from '../src/auth/verification.ts';
import { strings } from '../src/strings/he.ts';

const cutoffMs = Date.parse(EMAIL_VERIFICATION_CUTOFF);

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

test('password reset success uses the enumeration-safe Hebrew wording', () => {
  assert.equal(
    strings.auth_reset_sent,
    'אם הכתובת רשומה אצלנו, נשלח אליה קישור לאיפוס הסיסמה. כדאי לבדוק גם בתיקיית הספאם.',
  );
  assert.equal(passwordResetResultOf(null), 'sent');
  assert.equal(passwordResetShowsSuccess('sent'), true);
  assert.equal(passwordResetStartsCooldown('sent'), true);
});

test('password reset treats user-not-found as success', () => {
  assert.equal(passwordResetResultOf('auth/user-not-found'), 'sent');
  assert.equal(passwordResetResultOf('ERROR_USER_NOT_FOUND'), 'sent');
  assert.equal(passwordResetShowsSuccess(passwordResetResultOf('auth/user-not-found')), true);
  assert.notEqual(authErrorMessage('invalidCredentials'), strings.auth_reset_sent);
});

test('password reset network, too many attempts, and invalid email do not show success', () => {
  for (const code of [
    'auth/network-request-failed',
    'auth/too-many-requests',
    'auth/invalid-email',
  ]) {
    const result = passwordResetResultOf(code);
    assert.notEqual(result, 'sent');
    assert.equal(passwordResetShowsSuccess(result), false);
    assert.equal(passwordResetStartsCooldown(result), false);
  }
  assert.equal(passwordResetResultOf('auth/network-request-failed'), 'network');
  assert.equal(passwordResetResultOf('auth/too-many-requests'), 'tooManyRequests');
  assert.equal(passwordResetResultOf('auth/invalid-email'), 'invalidEmail');
  assert.equal(authErrorMessage('network'), strings.auth_error_network);
  assert.equal(authErrorMessage('tooManyRequests'), strings.auth_error_too_many);
  assert.equal(authErrorMessage('invalidEmail'), strings.auth_error_invalid_email);
});

test('resend stays disabled for 60 seconds after a successful send', () => {
  assert.equal(RESEND_COOLDOWN_SECONDS, 60);
  const started = 1_000_000;
  assert.equal(remainingCooldownSeconds(started, started), 60);
  assert.equal(remainingCooldownSeconds(started, started + 1_000), 59);
  assert.equal(remainingCooldownSeconds(started, started + 59_000), 1);
  assert.equal(remainingCooldownSeconds(started, started + 60_000), 0);
  assert.equal(remainingCooldownSeconds(started, started - 200), 60);
  assert.equal(remainingCooldownSeconds(null, started), 0);
  assert.equal(strings.auth_resend, 'שלח שוב');
  assert.equal(strings.auth_resend_wait(60), 'שליחה חוזרת בעוד \u206660\u2069 שניות');
});

test('pending verification gates a new unverified password account', () => {
  const user = {
    emailVerified: false,
    providerIds: ['password'],
    creationTime: '2026-12-26T00:00:00Z',
  };
  assert.equal(needsEmailVerification(user), true);
  assert.equal(resolveSessionKind(true, false, true), 'pendingVerification');
  assert.deepEqual(
    sessionOf(true, false, 'new@sorek.example', null, true, 'uid-new'),
    { kind: 'pendingVerification', email: 'new@sorek.example', uid: 'uid-new' },
  );
});

test('a verified password account enters as signed in', () => {
  const user = {
    emailVerified: true,
    providerIds: ['password'],
    creationTime: '2026-12-26T12:00:00Z',
  };
  assert.equal(needsEmailVerification(user), false);
  assert.equal(verificationCheckOutcome(user), 'verified');
  assert.equal(resolveSessionKind(true, false, false), 'signedIn');
});

test('an older unverified email account enters as it does today', () => {
  const user = {
    emailVerified: false,
    providerIds: ['password'],
    creationTime: '2026-12-25T23:59:59Z',
  };
  assert.equal(needsEmailVerification(user), false);
  assert.equal(cutoffMs, Date.parse('2026-12-26T00:00:00Z'));
  assert.deepEqual(
    sessionOf(true, false, 'old@sorek.example', 'Old'),
    { kind: 'signedIn', email: 'old@sorek.example', displayName: 'Old' },
  );
});

test('Google sign-in does not require extra verification, including a linked account', () => {
  assert.equal(
    needsEmailVerification({
      emailVerified: false,
      providerIds: ['google.com'],
      creationTime: '2026-12-26T12:00:00Z',
    }),
    false,
  );
  assert.equal(
    needsEmailVerification({
      emailVerified: false,
      providerIds: ['password', 'google.com'],
      creationTime: '2026-12-26T12:00:00Z',
    }),
    false,
  );
});

test('guest entry stays available without a firebase user', () => {
  assert.equal(resolveSessionKind(false, true, false), 'guest');
  assert.deepEqual(sessionOf(false, true, null, null), { kind: 'guest' });
});

test('reload after return admits a verified user and keeps an unverified user pending', () => {
  assert.equal(
    verificationCheckOutcome({
      emailVerified: true,
      providerIds: ['password'],
      creationTime: '2026-12-26T08:00:00Z',
    }),
    'verified',
  );
  assert.equal(
    verificationCheckOutcome({
      emailVerified: false,
      providerIds: ['password'],
      creationTime: '2026-12-26T08:00:00Z',
    }),
    'pending',
  );
  assert.equal(strings.auth_verify_not_yet, 'הכתובת עדיין לא אומתה. פתחו את הקישור במייל ונסו שוב.');
});

test('email correction keeps the pending address until Firebase updates the account', () => {
  assert.equal(displayEmail('old@sorek.example', 'new@sorek.example'), 'new@sorek.example');
  assert.equal(displayEmail('old@sorek.example', null), 'old@sorek.example');
  const storage = memoryStorage();
  writePendingEmail(storage, 'uid-1', 'new@sorek.example');
  assert.equal(readPendingEmail(storage, 'uid-1'), 'new@sorek.example');
  writePendingEmail(storage, 'uid-1', null);
  assert.equal(readPendingEmail(storage, 'uid-1'), null);
  assert.deepEqual(verificationResendTarget('new@sorek.example'), {
    kind: 'verifyBeforeUpdateEmail',
    email: 'new@sorek.example',
  });
  assert.deepEqual(verificationResendTarget(null), { kind: 'sendEmailVerification' });
});

test('email correction shows already registered under the field when Firebase reports it', () => {
  const taken = emailCorrectionResultOfCode('taken@sorek.example', 'auth/email-already-in-use');
  assert.deepEqual(taken, { kind: 'field', error: 'emailInUse' });
  assert.equal(emailCorrectionReturnsToVerification(taken), false);
  assert.equal(emailCorrectionShowsNeutralNotice(null), false);
  assert.equal(fieldErrorMessage('emailInUse'), 'כתובת הדוא״ל כבר רשומה');
  assert.equal(strings.auth_error_email_in_use, 'כתובת הדוא״ל כבר רשומה');
  assert.equal(emailCorrectionFieldErrorOf(''), 'required');
  assert.equal(emailCorrectionFieldErrorOf('not-an-email'), 'invalidEmail');
  assert.equal(fieldErrorMessage('required'), strings.auth_error_required);
  assert.equal(fieldErrorMessage('invalidEmail'), strings.auth_error_email);
  assert.deepEqual(
    emailCorrectionResultOfCode('taken@sorek.example', 'ERROR_EMAIL_ALREADY_IN_USE'),
    { kind: 'field', error: 'emailInUse' },
  );
});

test('email correction requires recent login without treating it as a silent sign-out', () => {
  assert.deepEqual(
    emailCorrectionResultOfCode('new@sorek.example', 'auth/requires-recent-login'),
    { kind: 'banner', error: 'recentLogin' },
  );
  assert.equal(authErrorOfCode('auth/requires-recent-login'), 'recentLogin');
  assert.equal(authErrorMessage('recentLogin'), strings.auth_error_recent_login);
  assert.equal(
    strings.auth_error_recent_login,
    'יש להתחבר מחדש לפני תיקון כתובת הדוא״ל.',
  );
  assert.equal(
    emailCorrectionReturnsToVerification(
      emailCorrectionResultOfCode('new@sorek.example', 'auth/requires-recent-login'),
    ),
    false,
  );
});

test('a successful correction request stores the new address as pending', () => {
  const result = emailCorrectionResultOfCode('  next@sorek.example  ', null);
  assert.deepEqual(result, { kind: 'sent', pendingEmail: 'next@sorek.example' });
  assert.equal(emailCorrectionReturnsToVerification(result), true);
  assert.equal(emailCorrectionShowsNeutralNotice('next@sorek.example'), true);
  assert.equal(emailCorrectionShowsNeutralNotice(null), false);
  assert.equal(
    strings.auth_verify_correction_if_available,
    'אם הכתובת פנויה, נשלח אליה קישור לאימות. כדאי לבדוק גם בספאם.',
  );
  assert.equal(strings.auth_verify_sent_before, 'שלחנו מייל אימות אל ');
  assert.equal(strings.auth_verify_sent_after, '. כדאי לבדוק גם בספאם.');
  assert.notEqual(strings.auth_verify_correction_if_available, strings.auth_verify_sent_before);
});
