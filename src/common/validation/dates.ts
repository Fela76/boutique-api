import {
  EARLIEST_BUSINESS_DATE,
  FUTURE_TOLERANCE_DAYS,
  MAX_EXPIRY_YEARS,
  MessageCode,
  type MessageCodeValue,
} from './rules';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** AAAA-MM-JJ, ou une date-heure ISO 8601 complète avec fuseau (« …T10:00:00Z », « …+00:00 »). */
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const DAY_MS = 86_400_000;
const EARLIEST = Date.parse(EARLIEST_BUSINESS_DATE);
const LATEST_FILTER = Date.UTC(2100, 11, 31, 23, 59, 59);

/** Lit « AAAA-MM-JJ » : le jour doit exister (pas de 31 février). */
function parseDay(text: string): number | null {
  const match = DAY.exec(text);
  if (match === null) {
    return null;
  }
  const [, year, month, day] = match;
  const time = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const date = new Date(time);
  const valid =
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
  return valid ? time : null;
}

/** Le moment d'une date saisie (jour seul ou date-heure) ; `null` si elle n'est pas réelle. */
function parseMoment(text: string, allowTime: boolean): number | null {
  const day = parseDay(text);
  if (day !== null) {
    return day;
  }
  if (!allowTime || !DATE_TIME.test(text)) {
    return null;
  }
  const time = Date.parse(text);
  return Number.isNaN(time) ? null : time;
}

/** Minuit (UTC = heure de Conakry) du jour de `now`. */
function startOfDay(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

export interface DateOptions {
  /** Accepte aussi une date-heure ISO 8601 complète. */
  allowTime?: boolean;
}

/**
 * Date d'une opération (achat, dépense, réception, vente) : réelle, pas avant 2020-01-01, pas dans
 * le futur. Conakry est en UTC+0 ; on tolère un jour d'avance (horloge de téléphone).
 */
export function checkBusinessDate(
  value: unknown,
  now: Date = new Date(),
  options: DateOptions = {},
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.dateInvalid;
  }
  const moment = parseMoment(value, options.allowTime === true);
  if (moment === null) {
    return MessageCode.dateInvalid;
  }
  if (moment < EARLIEST) {
    return MessageCode.dateTooOld;
  }
  // Un jour seul : au plus demain. Une date-heure : au plus 24 h après maintenant.
  const limit = DAY.test(value)
    ? startOfDay(now) + (FUTURE_TOLERANCE_DAYS + 1) * DAY_MS
    : now.getTime() + FUTURE_TOLERANCE_DAYS * DAY_MS + 1;
  return moment >= limit ? MessageCode.dateFuture : null;
}

/**
 * Date d'un FILTRE de liste (« du … au … ») : réelle, entre 2020-01-01 et 2100-12-31. Contrairement à
 * la date d'une opération, elle peut être dans le futur (« ce mois-ci » finit dans quelques jours).
 */
export function checkFilterDate(
  value: unknown,
  options: DateOptions = {},
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.dateInvalid;
  }
  const moment = parseMoment(value, options.allowTime === true);
  if (moment === null) {
    return MessageCode.dateInvalid;
  }
  if (moment < EARLIEST) {
    return MessageCode.dateTooOld;
  }
  return moment > LATEST_FILTER ? MessageCode.dateRange : null;
}

/** Date de péremption : réelle, pas avant 2020-01-01, dans 10 ans au plus. */
export function checkExpiryDate(
  value: unknown,
  now: Date = new Date(),
  options: DateOptions = {},
): MessageCodeValue | null {
  if (typeof value !== 'string') {
    return MessageCode.dateInvalid;
  }
  const moment = parseMoment(value, options.allowTime === true);
  if (moment === null) {
    return MessageCode.dateInvalid;
  }
  if (moment < EARLIEST) {
    return MessageCode.dateTooOld;
  }
  const limit = new Date(startOfDay(now));
  limit.setUTCFullYear(limit.getUTCFullYear() + MAX_EXPIRY_YEARS);
  return moment > limit.getTime() ? MessageCode.dateRange : null;
}

/** Une période de filtre : « du » ne vient pas après « au ». */
export function isOrderedPeriod(from: unknown, to: unknown): boolean {
  if (typeof from !== 'string' || typeof to !== 'string') {
    return true;
  }
  const start = parseMoment(from, true);
  const end = parseMoment(to, true);
  return start === null || end === null || start <= end;
}
