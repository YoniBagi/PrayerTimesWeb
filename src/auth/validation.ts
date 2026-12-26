/**
 * Login form validation. Rules match the Android AuthViewModel:
 * trim the email, same pattern check, password at least 6 characters,
 * confirm comparison only when creating an account.
 */

export type AuthMode = 'signIn' | 'create';

export type FieldError = 'required' | 'invalidEmail' | 'shortPassword' | 'mismatch' | 'emailInUse';

export interface AuthFormErrors {
  emailError: FieldError | null;
  passwordError: FieldError | null;
  confirmError: FieldError | null;
}

export function emailErrorOf(email: string): FieldError | null {
  if (email.trim() === '') return 'required';
  if (!isValidEmail(email.trim())) return 'invalidEmail';
  return null;
}

export function passwordErrorOf(password: string): FieldError | null {
  if (password.length === 0) return 'required';
  if (password.length < 6) return 'shortPassword';
  return null;
}

export function confirmErrorOf(password: string, confirm: string): FieldError | null {
  if (confirm.length === 0) return 'required';
  if (confirm !== password) return 'mismatch';
  return null;
}

export function validateAuthForm(
  mode: AuthMode,
  email: string,
  password: string,
  confirmPassword: string,
): AuthFormErrors {
  return {
    emailError: emailErrorOf(email),
    passwordError: passwordErrorOf(password),
    confirmError: mode === 'create' ? confirmErrorOf(password, confirmPassword) : null,
  };
}

export function hasFieldErrors(errors: AuthFormErrors): boolean {
  return errors.emailError !== null || errors.passwordError !== null || errors.confirmError !== null;
}

/** Same pattern as Android: one @, a domain with a dot that is not first or last, no whitespace. */
export function isValidEmail(email: string): boolean {
  const at = email.indexOf('@');
  if (at <= 0 || at !== email.lastIndexOf('@')) return false;
  const domain = email.slice(at + 1);
  const dot = domain.indexOf('.');
  if (dot <= 0 || dot >= domain.length - 1) return false;
  for (const char of email) {
    if (/\s/.test(char)) return false;
  }
  return true;
}
