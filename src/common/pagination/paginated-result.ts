/**
 * Résultat paginé renvoyé par un service. `ResponseInterceptor` le transforme
 * en `{ success, data: items, meta: { page, limit, total, totalPages } }`.
 */
export class PaginatedResult<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;

  constructor(params: {
    items: readonly T[];
    total: number;
    page: number;
    limit: number;
  }) {
    this.items = params.items;
    this.total = params.total;
    this.page = params.page;
    this.limit = params.limit;
  }

  get totalPages(): number {
    if (this.limit <= 0) {
      return 0;
    }
    return Math.ceil(this.total / this.limit);
  }
}

export function isPaginatedResult(
  value: unknown,
): value is PaginatedResult<unknown> {
  return value instanceof PaginatedResult;
}
