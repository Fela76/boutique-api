/**
 * Registre des codes d'erreur métier (repris de SmartSMS).
 *
 * Le code est centralisé, le message ne l'est pas : le message est écrit là où
 * l'erreur se produit, avec ses chiffres (« Ce code-barres est déjà utilisé par
 * Savon Lux 125 g »).
 *
 * N'ajouter un code que si l'interface réagit autrement grâce à lui. Un code
 * publié devient un contrat avec le web : on ne le renomme pas.
 * Documentation pour le web : docs/error-codes.md.
 */
export const ErrorCode = {
  // ── Saisie ──
  /** Une saisie est refusée. `details.fields` : la liste `{ field, code }` (code stable, ex. `phone.invalid`). */
  VALIDATION_ERROR: 'VALIDATION_ERROR',

  // ── Authentification ──
  /** Trop d'échecs de connexion. `details.retryAfter` en secondes. */
  LOGIN_TEMPORARILY_LOCKED: 'LOGIN_TEMPORARILY_LOCKED',
  /** Compte désactivé par l'administrateur (connexion refusée, ou session en cours coupée). */
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  /** Mot de passe provisoire à changer avant toute autre action. */
  MUST_CHANGE_PASSWORD: 'MUST_CHANGE_PASSWORD',
  /** Appareil inconnu ou désactivé pour cette boutique. */
  DEVICE_NOT_REGISTERED: 'DEVICE_NOT_REGISTERED',
  DEVICE_REVOKED: 'DEVICE_REVOKED',
  DEVICE_LIMIT_REACHED: 'DEVICE_LIMIT_REACHED',
  /** Identifiant de connexion déjà pris. */
  IDENTIFIANT_ALREADY_USED: 'IDENTIFIANT_ALREADY_USED',

  // ── Catalogue ──
  /** `details.productId` : produit qui porte déjà ce code-barres. */
  BARCODE_ALREADY_USED: 'BARCODE_ALREADY_USED',
  /** Ajout rapide : un produit actif porte déjà ce nom. `details.productId` : ce produit (proposer « Ajouter du stock »). */
  PRODUCT_NAME_EXISTS: 'PRODUCT_NAME_EXISTS',
  /** Un conditionnement contient un nombre entier d'unités, > 1 (RG-21). */
  PACKAGING_INVALID_QUANTITY: 'PACKAGING_INVALID_QUANTITY',
  /** `details.unit` : l'unité n'accepte pas de quantité décimale (RG-17). */
  DECIMAL_NOT_ALLOWED: 'DECIMAL_NOT_ALLOWED',
  /** Nom d'unité, de catégorie ou de conditionnement déjà pris. */
  NAME_ALREADY_USED: 'NAME_ALREADY_USED',

  // ── Stock et inventaires ──
  /** « Autre » choisi sans précision, ou motif inadapté (RG-24). */
  REASON_INVALID: 'REASON_INVALID',
  /** `details.reversedById` : le mouvement a déjà été annulé (RG-25). */
  MOVEMENT_ALREADY_REVERSED: 'MOVEMENT_ALREADY_REVERSED',
  /** Mouvement de vente : passer par l'annulation de la vente. */
  MOVEMENT_NOT_REVERSIBLE: 'MOVEMENT_NOT_REVERSIBLE',
  /** Session d'inventaire validée ou abandonnée : plus modifiable. */
  INVENTORY_CLOSED: 'INVENTORY_CLOSED',
  /** `details.inventoryId` : une autre session est déjà en cours. */
  INVENTORY_ALREADY_OPEN: 'INVENTORY_ALREADY_OPEN',

  // ── Achats ──
  /** `details.restant` : quantité encore attendue sur la ligne (RG-14). */
  RECEPTION_EXCEEDS_ORDERED: 'RECEPTION_EXCEEDS_ORDERED',

  // ── Ventes et dettes ──
  /** `details.plafondPct` : plafond de remise autorisé. */
  PRICE_REQUIRED: 'PRICE_REQUIRED',
  PRICE_BELOW_MIN: 'PRICE_BELOW_MIN',
  DISCOUNT_BELOW_MIN: 'DISCOUNT_BELOW_MIN',
  DISCOUNT_ABOVE_LIMIT: 'DISCOUNT_ABOVE_LIMIT',
  SALE_ALREADY_CANCELLED: 'SALE_ALREADY_CANCELLED',
  /** `details.resteDu` : montant dû exact. */
  PAYMENT_EXCEEDS_DEBT: 'PAYMENT_EXCEEDS_DEBT',
  /** Anomalie « à vérifier » déjà traitée. */
  ANOMALY_ALREADY_RESOLVED: 'ANOMALY_ALREADY_RESOLVED',
  /** Dépense annulée : elle ne se modifie ni ne s'annule plus. */
  EXPENSE_CANCELLED: 'EXPENSE_CANCELLED',
  PURCHASE_NOT_EDITABLE: 'PURCHASE_NOT_EDITABLE',

  // ── Réglages ──
  /** Moyen de paiement désactivé dans les réglages de la boutique. */
  PAYMENT_METHOD_DISABLED: 'PAYMENT_METHOD_DISABLED',
  /** `details.maxKo` : poids maximum de l'image acceptée. */
  IMAGE_TOO_LARGE: 'IMAGE_TOO_LARGE',
  /** Pas une image jpg, png ou webp. */
  IMAGE_INVALID: 'IMAGE_INVALID',
  /** Mot de passe actuel faux (changement d'identifiant). */
  WRONG_PASSWORD: 'WRONG_PASSWORD',

  // ── E-mail de récupération (patron) ──
  /** Un vendeur n'a pas d'e-mail de récupération (403). */
  EMAIL_NOT_ALLOWED: 'EMAIL_NOT_ALLOWED',
  /** Adresse déjà utilisée par un autre compte (409). */
  EMAIL_ALREADY_USED: 'EMAIL_ALREADY_USED',
  /** `details.restants` : essais restants avant d'annuler le code (400). */
  EMAIL_CODE_INVALID: 'EMAIL_CODE_INVALID',
  /** Code expiré ou absent : en demander un nouveau (410). */
  EMAIL_CODE_EXPIRED: 'EMAIL_CODE_EXPIRED',
  /** 5 essais ratés : le code est annulé, en demander un nouveau (429). */
  EMAIL_CODE_TOO_MANY: 'EMAIL_CODE_TOO_MANY',
  /** Lien de réinitialisation expiré, déjà utilisé, remplacé ou faux (410) : en demander un nouveau. */
  RESET_LINK_INVALID: 'RESET_LINK_INVALID',
  /** L'e-mail n'a pas pu partir (502) : réessayer plus tard. */
  MAIL_UNAVAILABLE: 'MAIL_UNAVAILABLE',

  // ── Suppressions ──
  /** `details.blockers` : ce qui empêche la suppression (ventes, achats, stock…). */
  CANNOT_DELETE_HAS_HISTORY: 'CANNOT_DELETE_HAS_HISTORY',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];
