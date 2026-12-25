import { LIMITS, MessageCode, type MessageCodeValue } from './rules';

/**
 * Règle d'un NOUVEAU mot de passe (création, changement, réinitialisation) : 8 à 128 caractères,
 * au moins une lettre et un chiffre, jamais que des espaces, différent de l'identifiant.
 * Le mot de passe n'est jamais nettoyé ni coupé : il est pris tel quel.
 * La connexion n'applique pas cette règle (voir `LIMITS.loginPassword`).
 */
export function checkNewPassword(
  value: unknown,
  identifiant?: unknown,
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.textType;
  }
  if (value.trim() === '') {
    return MessageCode.passwordOnlySpaces;
  }
  if (value.length < LIMITS.password.min) {
    return MessageCode.passwordTooShort;
  }
  if (value.length > LIMITS.password.max) {
    return MessageCode.passwordTooLong;
  }
  if (!/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) {
    return MessageCode.passwordWeak;
  }
  if (
    typeof identifiant === 'string' &&
    identifiant.trim() !== '' &&
    identifiant.trim().toLowerCase() === value.trim().toLowerCase()
  ) {
    return MessageCode.passwordSameAsLogin;
  }
  return null;
}
