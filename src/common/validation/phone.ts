import { FOREIGN_PHONE_DIGITS, GUINEA_DIAL_CODE } from './rules';

/** Numéro guinéen sans indicatif : 9 chiffres, 6 = portable, 3 = fixe. */
const GUINEA_NATIONAL = /^[63]\d{8}$/;

/** Les séparateurs permis à la saisie : espaces, points, tirets, parenthèses. */
const SEPARATORS = /[\s.\-()]/g;

export interface PhoneParts {
  /** Forme enregistrée : « +224622000001 » ou « +221771234567 ». */
  e164: string;
  /** Guinéen (indicatif 224) ou étranger. */
  guinean: boolean;
  /** Les 9 chiffres d'un numéro guinéen (sert d'identifiant de connexion) ; sinon `null`. */
  national: string | null;
}

/**
 * Lit un téléphone saisi. Guinéen par défaut : 9 chiffres commençant par 6 ou 3, avec ou sans
 * « +224 » (« 224 », « 00224 » acceptés). Un numéro étranger doit commencer par « + » (ou « 00 »)
 * et compter 8 à 15 chiffres. Rend `null` si le numéro n'est pas valide.
 */
export function parsePhone(raw: unknown): PhoneParts | null {
  if (typeof raw !== 'string') {
    return null;
  }
  let text = raw.replace(SEPARATORS, '');
  if (text.startsWith('00')) {
    text = `+${text.slice(2)}`;
  }
  const plus = text.startsWith('+');
  const digits = plus ? text.slice(1) : text;
  if (!/^\d+$/.test(digits)) {
    return null;
  }
  if (!plus) {
    if (GUINEA_NATIONAL.test(digits)) {
      return guinean(digits);
    }
    // « 224622000001 » saisi sans le plus.
    if (digits.startsWith(GUINEA_DIAL_CODE)) {
      const national = digits.slice(GUINEA_DIAL_CODE.length);
      return GUINEA_NATIONAL.test(national) ? guinean(national) : null;
    }
    return null;
  }
  if (digits.startsWith(GUINEA_DIAL_CODE)) {
    const national = digits.slice(GUINEA_DIAL_CODE.length);
    return GUINEA_NATIONAL.test(national) ? guinean(national) : null;
  }
  if (digits.startsWith('0')) {
    return null;
  }
  if (
    digits.length < FOREIGN_PHONE_DIGITS.min ||
    digits.length > FOREIGN_PHONE_DIGITS.max
  ) {
    return null;
  }
  return { e164: `+${digits}`, guinean: false, national: null };
}

function guinean(national: string): PhoneParts {
  return { e164: `+${GUINEA_DIAL_CODE}${national}`, guinean: true, national };
}

export function isValidPhone(raw: unknown): boolean {
  return parsePhone(raw) !== null;
}

/** La forme enregistrée d'un téléphone valide ; un texte invalide est rendu tel quel (le validateur le refusera). */
export function normalizePhone(raw: unknown): unknown {
  const parts = parsePhone(raw);
  return parts === null ? raw : parts.e164;
}
