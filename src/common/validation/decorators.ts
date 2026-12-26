import { Transform, Type } from 'class-transformer';
import {
  isEmail,
  IsOptional,
  ValidateBy,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { applyDecorators } from '@nestjs/common';
import { checkBarcode } from './barcode';
import {
  checkBusinessDate,
  checkExpiryDate,
  checkFilterDate,
  isOrderedPeriod,
  type DateOptions,
} from './dates';
import { checkImage, type ImageRule } from './image';
import { checkIdentifiant, normalizeIdentifiant } from './identifiant';
import { checkAmount, checkPercent, checkQuantity } from './numbers';
import { checkNewPassword } from './password';
import { isValidPhone, normalizePhone } from './phone';
import { cleanString, cleanText } from './sanitize';
import { LIMITS, MessageCode, type MessageCodeValue } from './rules';
import { checkText, TEXT_RULES, type TextRule } from './text-rules';

type Check = (
  value: unknown,
  args: ValidationArguments,
) => MessageCodeValue | null;

/**
 * Un validateur à un seul refus par champ : son message EST le code stable (« phone.invalid »).
 * Le code est recalculé pour le message, jamais la valeur saisie.
 */
function rule(name: string, check: Check, options?: ValidationOptions) {
  return ValidateBy(
    {
      name,
      validator: {
        validate: (value: unknown, args?: ValidationArguments): boolean =>
          args !== undefined && check(value, args) === null,
        defaultMessage: (args?: ValidationArguments): string =>
          (args === undefined ? null : check(args.value, args)) ?? name,
      },
    },
    options,
  );
}

/** Options communes à tous les champs. */
export interface FieldOptions {
  /** Le champ peut manquer (ou valoir `null`) : une modification (PATCH) ne valide que ce qui est envoyé. */
  optional?: boolean;
  /**
   * Un texte vide après nettoyage : `reject` (défaut, « obligatoire »), `null` (devient `null`),
   * `allow` (le vide est une valeur permise : slogan, adresse…).
   */
  empty?: 'reject' | 'null' | 'allow';
  /** Remplace la longueur minimale ou maximale du catalogue (ex. catégorie : 60). */
  min?: number;
  max?: number;
  /** Valeur reçue dans une URL (« 5000 » est un texte) : convertie en nombre. */
  fromQuery?: boolean;
}

function optionalIf(options: { optional?: boolean }): PropertyDecorator[] {
  return options.optional === true ? [IsOptional()] : [];
}

/** Le texte nettoyé ; « vide » devient `null` quand le champ le demande. */
function textTransform(options: FieldOptions, multiline: boolean) {
  return Transform(
    ({ value }: { value: unknown }) => {
      const cleaned = cleanText(value, multiline);
      return cleaned === '' && options.empty === 'null' ? null : cleaned;
    },
    { toClassOnly: true },
  );
}

function textField(
  base: TextRule,
  options: FieldOptions = {},
  multiline = base.multiline === true,
): PropertyDecorator {
  const textRule: TextRule = {
    ...base,
    min: options.min ?? base.min,
    max: options.max ?? base.max,
    allowEmpty: options.empty === 'allow' || base.allowEmpty === true,
    multiline,
  };
  return applyDecorators(
    textTransform(options, multiline),
    ...optionalIf(options),
    rule(`text.${base.kind}`, (value) => checkText(value, textRule)),
  );
}

/** Nom de personne : client, utilisateur, profil. 2–80, lettres (tous alphabets), espace, ’ ' - . */
export const PersonName = (options?: FieldOptions): PropertyDecorator =>
  textField(TEXT_RULES.personName, options);
/** Nom commercial : produit, fournisseur, catégorie, boutique… 2–120. */
export const CommercialName = (options?: FieldOptions): PropertyDecorator =>
  textField(TEXT_RULES.commercialName, options);
/** Nom d'une unité ou d'un conditionnement : 1–40 (« g », « l », « m » sont valides). */
export const UnitName = (options?: FieldOptions): PropertyDecorator =>
  textField(TEXT_RULES.unitName, options);
/** Texte libre court : motif, précision, note. 3–200, une ligne, sans balise. */
export const ShortText = (options?: FieldOptions): PropertyDecorator =>
  textField(TEXT_RULES.shortText, options);
/** Texte libre long : notes, description, adresse. 0–500, sans balise. */
export const LongText = (
  options?: FieldOptions & { multiline?: boolean },
): PropertyDecorator =>
  textField(TEXT_RULES.longText, options, options?.multiline === true);
/** Référence de paiement : 0–60, lettres, chiffres, - _ / et espace. */
export const Reference = (options?: FieldOptions): PropertyDecorator =>
  textField(TEXT_RULES.reference, options);

/** Téléphone guinéen (ou étranger avec « + »), enregistré sous sa forme canonique « +224622000001 ». */
export function Phone(options: FieldOptions = {}): PropertyDecorator {
  return applyDecorators(
    Transform(
      ({ value }: { value: unknown }) => {
        const cleaned = cleanText(value);
        if (cleaned === '' && options.empty === 'null') {
          return null;
        }
        return normalizePhone(cleaned);
      },
      { toClassOnly: true },
    ),
    ...optionalIf(options),
    rule('phone', (value) =>
      (value === '' && options.empty === 'allow') || isValidPhone(value)
        ? null
        : MessageCode.phoneInvalid,
    ),
  );
}

/** Identifiant de connexion : 3–32 `a-z 0-9 . _ -` en minuscules, ou un téléphone valide. */
export function Identifiant(options: FieldOptions = {}): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => normalizeIdentifiant(value), {
      toClassOnly: true,
    }),
    ...optionalIf(options),
    rule('identifiant', (value) => checkIdentifiant(value)),
  );
}

/**
 * NOUVEAU mot de passe (création, changement, réinitialisation) : 8–128, une lettre et un chiffre,
 * pas que des espaces, différent de l'identifiant. Jamais nettoyé : pris tel quel.
 * `loginField` : la propriété du même objet qui porte l'identifiant.
 */
export function NewPassword(
  options: { loginField?: string } = {},
): PropertyDecorator {
  return rule('newPassword', (value, args) =>
    checkNewPassword(
      value,
      options.loginField === undefined
        ? undefined
        : (args.object as Record<string, unknown>)[options.loginField],
    ),
  );
}

/** Mot de passe de CONNEXION : 1–128 seulement, un compte existant doit toujours pouvoir entrer. */
export function LoginPassword(): PropertyDecorator {
  const { min, max } = LIMITS.loginPassword;
  return rule('loginPassword', (value) => {
    if (typeof value !== 'string') {
      return MessageCode.textType;
    }
    if (value.length < min) {
      return MessageCode.textRequired;
    }
    return value.length > max ? MessageCode.textTooLong : null;
  });
}

/** Montant en GNF : entier, `min` 1 (défaut) ou 0, au plus `MAX_AMOUNT`. */
export function Gnf(
  options: Omit<FieldOptions, 'min' | 'max'> & { min?: 0 | 1 } = {},
): PropertyDecorator {
  const min = options.min ?? 1;
  return applyDecorators(
    ...(options.fromQuery === true ? [Type(() => Number)] : []),
    ...optionalIf(options),
    rule('gnf', (value) => checkAmount(value, min)),
  );
}

/** Quantité : 3 décimales au plus, > 0 (défaut) ou ≥ 0 (`zero`), au plus 1 000 000. */
export function Quantity(
  options: Omit<FieldOptions, 'min' | 'max'> & {
    min?: 'positive' | 'zero';
  } = {},
): PropertyDecorator {
  const min = options.min ?? 'positive';
  return applyDecorators(
    ...(options.fromQuery === true ? [Type(() => Number)] : []),
    ...optionalIf(options),
    rule('quantity', (value) => checkQuantity(value, min)),
  );
}

/** Seuil d'alerte : ≥ 0, au plus 1 000 000, mêmes décimales que l'unité. */
export const Threshold = (
  options: Omit<FieldOptions, 'min' | 'max'> = {},
): PropertyDecorator => Quantity({ ...options, min: 'zero' });

/** Pourcentage : 0 à 100, 2 décimales au plus. */
export function Percent(options: FieldOptions = {}): PropertyDecorator {
  return applyDecorators(
    ...optionalIf(options),
    rule('percent', (value) => checkPercent(value)),
  );
}

/** Code-barres : 4–32 `A-Z a-z 0-9 -`, clé de contrôle vérifiée pour un EAN-8, UPC-A, EAN-13 ou ITF-14. */
export function Barcode(options: FieldOptions = {}): PropertyDecorator {
  return applyDecorators(
    textTransform({ ...options, empty: options.empty ?? 'null' }, false),
    ...optionalIf(options),
    rule('barcode', (value) => {
      const verdict = checkBarcode(value);
      if (verdict === 'ok') {
        return null;
      }
      return verdict === 'checksum'
        ? MessageCode.barcodeChecksum
        : MessageCode.barcodeInvalid;
    }),
  );
}

/** E-mail : valide, 120 caractères au plus, enregistré en minuscules. */
export function Email(options: FieldOptions = {}): PropertyDecorator {
  return applyDecorators(
    Transform(
      ({ value }: { value: unknown }) => {
        const cleaned = cleanString(value);
        if (cleaned === undefined) {
          return value;
        }
        return cleaned === '' && options.empty === 'null'
          ? null
          : cleaned.toLowerCase();
      },
      { toClassOnly: true },
    ),
    ...optionalIf(options),
    rule('email', (value) => {
      if (typeof value !== 'string') {
        return MessageCode.textType;
      }
      if (value === '') {
        return options.empty === 'allow' ? null : MessageCode.textRequired;
      }
      return value.length <= LIMITS.email.max && isEmail(value)
        ? null
        : MessageCode.emailInvalid;
    }),
  );
}

const LEGAL_ID = /^[A-Z0-9./\- ]+$/;

/** RCCM ou NIF : 5–40 `A-Z 0-9 . / -` et espace, enregistré en majuscules. */
export function LegalId(options: FieldOptions = {}): PropertyDecorator {
  const { min, max } = LIMITS.legalId;
  return applyDecorators(
    Transform(
      ({ value }: { value: unknown }) => {
        const cleaned = cleanString(value);
        return cleaned === undefined ? value : cleaned.toUpperCase();
      },
      { toClassOnly: true },
    ),
    ...optionalIf(options),
    rule('legalId', (value) => {
      if (typeof value !== 'string') {
        return MessageCode.textType;
      }
      if (value === '') {
        return options.empty === 'allow' ? null : MessageCode.textRequired;
      }
      return value.length >= min && value.length <= max && LEGAL_ID.test(value)
        ? null
        : MessageCode.legalIdInvalid;
    }),
  );
}

/** Date d'une opération (achat, dépense, réception) : réelle, ≥ 2020-01-01, pas dans le futur. */
export function BusinessDate(
  options: FieldOptions & DateOptions = {},
): PropertyDecorator {
  return applyDecorators(
    ...optionalIf(options),
    rule('businessDate', (value) =>
      checkBusinessDate(value, new Date(), {
        allowTime: options.allowTime === true,
      }),
    ),
  );
}

/** Date d'un filtre de liste (« du … au … ») : réelle, 2020 à 2100, le futur est permis. */
export function FilterDate(
  options: FieldOptions & DateOptions = {},
): PropertyDecorator {
  return applyDecorators(
    ...optionalIf(options),
    rule('filterDate', (value) =>
      checkFilterDate(value, { allowTime: options.allowTime === true }),
    ),
  );
}

/** Date de péremption : réelle, ≥ 2020-01-01, dans 10 ans au plus. */
export function ExpiryDate(
  options: FieldOptions & DateOptions = {},
): PropertyDecorator {
  return applyDecorators(
    ...optionalIf(options),
    rule('expiryDate', (value) =>
      checkExpiryDate(value, new Date(), {
        allowTime: options.allowTime === true,
      }),
    ),
  );
}

/** Fin d'une période de filtre : pas avant le champ de début (`from` ≤ `to`). */
export function PeriodEnd(fromField: string): PropertyDecorator {
  return rule('periodEnd', (value, args) =>
    isOrderedPeriod((args.object as Record<string, unknown>)[fromField], value)
      ? null
      : MessageCode.dateRange,
  );
}

/** Recherche : nettoyée, 100 caractères au plus. Une recherche vide est permise. */
export function SearchText(): PropertyDecorator {
  return applyDecorators(
    textTransform({}, false),
    IsOptional(),
    rule('search', (value) => {
      if (typeof value !== 'string') {
        return MessageCode.textType;
      }
      return value.length <= LIMITS.search.max ? null : MessageCode.textTooLong;
    }),
  );
}

/**
 * Identifiant saisi À LA CONNEXION : nettoyé et mis sous la même forme que ceux qu'on enregistre
 * (« 622 00 00 01 » = « +224622000001 »), 3 à 64 caractères. Aucune autre exigence : un compte
 * existant doit toujours pouvoir se connecter.
 */
export function LoginIdentifiant(): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => normalizeIdentifiant(value), {
      toClassOnly: true,
    }),
    rule('loginIdentifiant', (value) => {
      if (typeof value !== 'string') {
        return MessageCode.textType;
      }
      if (value.length < 3) {
        return MessageCode.textTooShort;
      }
      return value.length > 64 ? MessageCode.textTooLong : null;
    }),
  );
}

/** Image envoyée en « data: » : jpg, png ou webp vérifiés par leurs octets, SVG refusé. */
export function ImageData(
  imageRule: ImageRule,
  options: FieldOptions = {},
): PropertyDecorator {
  return applyDecorators(
    ...optionalIf(options),
    rule('image', (value) => checkImage(value, imageRule)),
  );
}

/** Un objet JSON de taille bornée (le corps d'une opération de synchronisation). */
export function BoundedObject(maxChars: number): PropertyDecorator {
  return rule('boundedObject', (value) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return MessageCode.textType;
    }
    return JSON.stringify(value).length <= maxChars
      ? null
      : MessageCode.objectTooLarge;
  });
}
