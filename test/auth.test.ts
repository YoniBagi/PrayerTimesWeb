import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authErrorMessage, fieldErrorMessage } from '../src/auth/messages.ts';
import { authErrorOfCode, isGooglePopupBlocked, isGooglePopupCancelled } from '../src/auth/errors.ts';
import {
  readGuestFlag,
  resolveSessionKind,
  sessionOf,
  writeGuestFlag,
} from '../src/auth/session.ts';
import {
  confirmErrorOf,
  emailErrorOf,
  hasFieldErrors,
  isValidEmail,
  passwordErrorOf,
  validateAuthForm,
} from '../src/auth/validation.ts';
import { strings } from '../src/strings/he.ts';

test('email is required after trimming whitespace', () => {
  assert.equal(emailErrorOf(''), 'required');
  assert.equal(emailErrorOf('   '), 'required');
  assert.equal(fieldErrorMessage('required'), strings.auth_error_required);
});

test('email pattern matches the Android check', () => {
  assert.equal(isValidEmail('member@sorek.example'), true);
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(emailErrorOf('not-an-email'), 'invalidEmail');
  assert.equal(emailErrorOf('missing-domain@'), 'invalidEmail');
  assert.equal(emailErrorOf('@sorek.example'), 'invalidEmail');
  assert.equal(emailErrorOf('a@b'), 'invalidEmail');
  assert.equal(emailErrorOf('a@.example'), 'invalidEmail');
  assert.equal(emailErrorOf('a@b.'), 'invalidEmail');
  assert.equal(isValidEmail('a@b..co'), true);
  assert.equal(emailErrorOf('two@@sorek.example'), 'invalidEmail');
  assert.equal(emailErrorOf('has space@sorek.example'), 'invalidEmail');
  assert.equal(emailErrorOf('  member@sorek.example  '), null);
  assert.equal(fieldErrorMessage('invalidEmail'), strings.auth_error_email);
});

test('password must be present and at least 6 characters', () => {
  assert.equal(passwordErrorOf(''), 'required');
  assert.equal(passwordErrorOf('12345'), 'shortPassword');
  assert.equal(passwordErrorOf('123456'), null);
  assert.equal(fieldErrorMessage('shortPassword'), strings.auth_error_short_password);
});

test('confirm password is checked only when creating an account', () => {
  const signIn = validateAuthForm('signIn', 'member@sorek.example', 'secret1', '');
  assert.equal(signIn.confirmError, null);
  assert.equal(hasFieldErrors(signIn), false);

  const missing = validateAuthForm('create', 'member@sorek.example', 'secret1', '');
  assert.equal(missing.confirmError, 'required');

  const mismatch = validateAuthForm('create', 'member@sorek.example', 'secret1', 'secret2');
  assert.equal(mismatch.confirmError, 'mismatch');
  assert.equal(confirmErrorOf('secret1', 'secret1'), null);
  assert.equal(fieldErrorMessage('mismatch'), strings.auth_error_mismatch);
});

test('web auth codes map to the Android screen errors', () => {
  assert.equal(authErrorOfCode('auth/invalid-credential'), 'invalidCredentials');
  assert.equal(authErrorOfCode('auth/wrong-password'), 'invalidCredentials');
  assert.equal(authErrorOfCode('auth/user-not-found'), 'invalidCredentials');
  assert.equal(authErrorOfCode('auth/email-already-in-use'), 'emailInUse');
  assert.equal(authErrorOfCode('auth/weak-password'), 'weakPassword');
  assert.equal(authErrorOfCode('auth/network-request-failed'), 'network');
  assert.equal(authErrorOfCode('auth/too-many-requests'), 'tooManyRequests');
  assert.equal(authErrorOfCode('auth/invalid-email'), 'invalidEmail');
  assert.equal(authErrorOfCode('auth/requires-recent-login'), 'recentLogin');
  assert.equal(authErrorOfCode(null), 'generic');
  assert.equal(authErrorOfCode('auth/something-else'), 'generic');

  assert.equal(authErrorMessage('invalidCredentials'), strings.auth_error_credentials);
  assert.equal(authErrorMessage('emailInUse'), strings.auth_error_email_in_use);
  assert.equal(authErrorMessage('weakPassword'), strings.auth_error_weak_password);
  assert.equal(authErrorMessage('network'), strings.auth_error_network);
  assert.equal(authErrorMessage('tooManyRequests'), strings.auth_error_too_many);
  assert.equal(authErrorMessage('generic'), strings.auth_error_generic);
  assert.equal(authErrorMessage('invalidEmail'), strings.auth_error_invalid_email);
});

test('closing the Google popup is not treated as an error', () => {
  assert.equal(isGooglePopupCancelled('auth/popup-closed-by-user'), true);
  assert.equal(isGooglePopupCancelled('auth/cancelled-popup-request'), true);
  assert.equal(isGooglePopupCancelled('auth/popup-blocked'), false);
  assert.equal(isGooglePopupBlocked('auth/popup-blocked'), true);
});

test('firebase user wins over a guest visit', () => {
  assert.equal(resolveSessionKind(true, true), 'signedIn');
});

test('guest when there is no firebase user', () => {
  assert.equal(resolveSessionKind(false, true), 'guest');
});

test('signed out when nobody is here', () => {
  assert.equal(resolveSessionKind(false, false), 'signedOut');
});

test('signed in without the guest flag', () => {
  assert.equal(resolveSessionKind(true, false), 'signedIn');
});

test('session carries the firebase profile only when signed in', () => {
  assert.deepEqual(
    sessionOf(true, true, 'a@b.co', 'Ada'),
    { kind: 'signedIn', email: 'a@b.co', displayName: 'Ada' },
  );
  assert.deepEqual(
    sessionOf(false, true, 'a@b.co', 'Ada'),
    { kind: 'guest' },
  );
  assert.deepEqual(
    sessionOf(false, false, null, null),
    { kind: 'signedOut' },
  );
});

test('guest flag is stored only in the provided session storage', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  assert.equal(readGuestFlag(storage), false);
  writeGuestFlag(storage, true);
  assert.equal(readGuestFlag(storage), true);
  writeGuestFlag(storage, false);
  assert.equal(readGuestFlag(storage), false);
});
