import { cleanString } from './sanitize';
import { LIMITS, MessageCode, type MessageCodeValue } from './rules';
import { parsePhone } from './phone';

const LOGIN = /^[a-z0-9._-]+$/;

/**
 * La forme enregistrée d'un identifiant : nettoyé, en minuscules ; un téléphone valide devient
 * sa forme canonique (les 9 chiffres d'un numéro guinéen, « +… » pour un numéro étranger), pour
 * que « 622 00 00 01 » et « +224 622000001 » soient le même compte. Un texte invalide est rendu
 * nettoyé mais non transformé : le validateur le refusera.
 */
export function normalizeIdentifiant(raw: unknown): unknown {
  const text = cleanString(raw);
  if (text === undefined) {
    return raw;
  }
  const phone = parsePhone(text);
  if (phone !== null) {
    return phone.national ?? phone.e164;
  }
  return text.toLowerCase();
}

/** Juge un identifiant déjà normalisé : 3 à 32 caractères `a-z 0-9 . _ -`, ou un téléphone valide. */
export function checkIdentifiant(value: unknown): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.textType;
  }
  const { min, max } = LIMITS.identifiant;
  if (LOGIN.test(value) && value.length >= min && value.length <= max) {
    return null;
  }
  // Un numéro étranger normalisé commence par « + ».
  return value.startsWith('+') && parsePhone(value) !== null
    ? null
    : MessageCode.identifiantInvalid;
}
