import { LIMITS, MessageCode, type MessageCodeValue } from './rules';

/** La famille d'un texte, qui décide du jeu de caractères permis. */
export type TextKind = 'personName' | 'commercialName' | 'free' | 'reference';

export interface TextRule {
  kind: TextKind;
  min: number;
  max: number;
  /** Vide permis (slogan, adresse…) : la longueur minimale ne s'applique alors qu'à un texte non vide. */
  allowEmpty?: boolean;
  multiline?: boolean;
}

/** Lettres de tous les alphabets, espace, apostrophes droite et courbe, tiret, point. */
const PERSON_NAME = /^[\p{L}\p{M}'’.\- ]+$/u;
/** Un nom commence par une lettre. */
const STARTS_WITH_LETTER = /^\p{L}/u;
/** Lettres, chiffres, espace et . , - ' ’ / ( ) % + & x × ° # : " */
const COMMERCIAL_NAME = /^[\p{L}\p{M}\p{Nd}.,\-'’/()%+&×°#:" ]+$/u;
/** Une balise ou un début de balise : « <b », « </p », « <!-- », « <?php ». */
const TAG = /<[A-Za-z/!?]/;
/** Un début de formule de tableur. */
const FORMULA_START = /^[=+\-@]/;
const REFERENCE = /^[A-Za-z0-9\-_/ ]*$/;

function countLetters(text: string): number {
  return (text.match(/\p{L}/gu) ?? []).length;
}

function checkPersonName(value: string): MessageCodeValue | null {
  if (!PERSON_NAME.test(value)) {
    return MessageCode.nameInvalidChar;
  }
  if (countLetters(value) < 2) {
    return MessageCode.nameNoLetter;
  }
  return STARTS_WITH_LETTER.test(value) ? null : MessageCode.nameInvalidChar;
}

function checkCommercialName(value: string): MessageCodeValue | null {
  if (FORMULA_START.test(value)) {
    return MessageCode.nameFormula;
  }
  if (!COMMERCIAL_NAME.test(value)) {
    return MessageCode.nameInvalidChar;
  }
  return countLetters(value) >= 1 ? null : MessageCode.nameNoLetter;
}

function checkLength(value: string, rule: TextRule): MessageCodeValue | null {
  if (value.length > rule.max) {
    return MessageCode.textTooLong;
  }
  return value.length < rule.min ? MessageCode.textTooShort : null;
}

/** Juge un texte DÉJÀ nettoyé. Rend le code du refus, ou `null` si la règle est respectée. */
export function checkText(
  value: unknown,
  rule: TextRule,
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.textType;
  }
  if (value === '') {
    return rule.allowEmpty === true ? null : MessageCode.textRequired;
  }
  const length = checkLength(value, rule);
  if (length !== null) {
    return length;
  }
  switch (rule.kind) {
    case 'personName':
      return checkPersonName(value);
    case 'commercialName':
      return checkCommercialName(value);
    case 'reference':
      return REFERENCE.test(value) ? null : MessageCode.nameInvalidChar;
    case 'free':
      return TAG.test(value) ? MessageCode.textTags : null;
  }
}

/** Les règles par type, tirées du catalogue. */
export const TEXT_RULES = {
  personName: { kind: 'personName', ...LIMITS.personName },
  commercialName: { kind: 'commercialName', ...LIMITS.commercialName },
  unitName: { kind: 'commercialName', ...LIMITS.unitName },
  shortText: { kind: 'free', ...LIMITS.shortText },
  longText: { kind: 'free', ...LIMITS.longText, allowEmpty: true },
  reference: { kind: 'reference', ...LIMITS.reference, allowEmpty: true },
} as const satisfies Record<string, TextRule>;
