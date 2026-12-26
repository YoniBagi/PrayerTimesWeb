import { strings } from '../strings/he.ts';
import type { AuthError } from './errors';
import type { FieldError } from './validation';

export function fieldErrorMessage(error: FieldError): string {
  switch (error) {
    case 'required':
      return strings.auth_error_required;
    case 'invalidEmail':
      return strings.auth_error_email;
    case 'shortPassword':
      return strings.auth_error_short_password;
    case 'mismatch':
      return strings.auth_error_mismatch;
    case 'emailInUse':
      return strings.auth_error_email_in_use;
  }
}

export function authErrorMessage(error: AuthError): string {
  switch (error) {
    case 'invalidCredentials':
      return strings.auth_error_credentials;
    case 'emailInUse':
      return strings.auth_error_email_in_use;
    case 'weakPassword':
      return strings.auth_error_weak_password;
    case 'invalidEmail':
      return strings.auth_error_invalid_email;
    case 'network':
      return strings.auth_error_network;
    case 'tooManyRequests':
      return strings.auth_error_too_many;
    case 'recentLogin':
      return strings.auth_error_recent_login;
    case 'generic':
      return strings.auth_error_generic;
  }
}
