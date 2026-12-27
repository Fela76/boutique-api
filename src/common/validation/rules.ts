/**
 * Catalogue unique des règles de saisie de l'API (voir docs/reference/regles-saisie.md).
 *
 * Tout ce qui entre dans l'API (route HTTP, `/sync/push`, import Excel) passe par ces règles.
 * Chaque refus porte un CODE stable (« phone.invalid ») que le web traduit : un code publié
 * devient un contrat, on ne le renomme pas. Jamais de valeur saisie dans un message.
 */

/** Plafond unique d'un montant en GNF (mille milliards : l'ancien plafond, désormais en un seul endroit). */
export const MAX_AMOUNT = 1_000_000_000_000;
/** Plafond d'une quantité ou d'un seuil. */
export const MAX_QUANTITY = 1_000_000;
/** Décimales permises d'une quantité (RG-17 : kg, g, l, ml, m). */
export const QUANTITY_DECIMALS = 3;
export const PERCENT_DECIMALS = 2;

/** Les limites de longueur, par type de texte. */
export const LIMITS = {
  personName: { min: 2, max: 80 },
  commercialName: { min: 2, max: 120 },
  /** Unité, conditionnement : « g », « l », « m » sont des noms valides. */
  unitName: { min: 1, max: 40 },
  shortText: { min: 3, max: 200 },
  longText: { min: 0, max: 500 },
  reference: { min: 0, max: 60 },
  identifiant: { min: 3, max: 32 },
  password: { min: 8, max: 128 },
  /** La connexion ne durcit rien : un ancien mot de passe doit toujours passer. */
  loginPassword: { min: 1, max: 128 },
  barcode: { min: 4, max: 32 },
  email: { max: 120 },
  legalId: { min: 5, max: 40 },
  search: { max: 100 },
} as const;

/** Phone : 8 à 15 chiffres pour un numéro étranger. */
export const FOREIGN_PHONE_DIGITS = { min: 8, max: 15 } as const;
export const GUINEA_DIAL_CODE = '224';

/** Première date acceptée pour un achat, une dépense, une réception. */
export const EARLIEST_BUSINESS_DATE = '2020-01-01';
/** Une horloge de téléphone peut avancer : on tolère un jour. */
export const FUTURE_TOLERANCE_DAYS = 1;
export const MAX_EXPIRY_YEARS = 10;

/** Les codes de message (stables). */
export const MessageCode = {
  textType: 'text.type',
  textRequired: 'text.required',
  textTooShort: 'text.too-short',
  textTooLong: 'text.too-long',
  textTags: 'text.tags',
  nameInvalidChar: 'name.invalid-char',
  nameNoLetter: 'name.no-letter',
  nameFormula: 'name.formula',
  phoneInvalid: 'phone.invalid',
  identifiantInvalid: 'identifiant.invalid',
  passwordTooShort: 'password.too-short',
  passwordTooLong: 'password.too-long',
  passwordOnlySpaces: 'password.only-spaces',
  passwordWeak: 'password.weak',
  passwordSameAsLogin: 'password.same-as-login',
  amountInvalid: 'amount.invalid',
  amountMin: 'amount.min',
  amountMax: 'amount.max',
  quantityInvalid: 'quantity.invalid',
  quantityMin: 'quantity.min',
  quantityMax: 'quantity.max',
  quantityDecimals: 'quantity.decimals',
  percentInvalid: 'percent.invalid',
  barcodeInvalid: 'barcode.invalid',
  barcodeChecksum: 'barcode.checksum',
  emailInvalid: 'email.invalid',
  codeInvalid: 'code.invalid',
  legalIdInvalid: 'legal-id.invalid',
  dateInvalid: 'date.invalid',
  dateTooOld: 'date.too-old',
  dateFuture: 'date.future',
  dateRange: 'date.range',
  imageInvalid: 'image.invalid',
  imageTooLarge: 'image.too-large',
  objectTooLarge: 'object.too-large',
} as const;

export type MessageCodeValue = (typeof MessageCode)[keyof typeof MessageCode];
