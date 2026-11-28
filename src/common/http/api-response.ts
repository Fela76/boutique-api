/**
 * Contrat de réponse HTTP — identique à SmartSMS. Le frontend lit toujours
 * `success` en premier.
 */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SuccessResponse<T> {
  success: true;
  data: T;
  meta: PaginationMeta | Record<string, never>;
}

export interface ApiErrorBody {
  statusCode: number;
  /** Code stable, présent seulement si l'interface peut agir grâce à lui. */
  code?: string;
  /** Chaîne, ou tableau pour une erreur de validation class-validator. */
  message: string | string[];
  details?: Record<string, unknown>;
  error: string;
  path: string;
  timestamp: string;
}

export interface ErrorResponse {
  success: false;
  error: ApiErrorBody;
}

export function isSuccessEnvelope(
  value: unknown,
): value is SuccessResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    value.success === true &&
    'data' in value
  );
}
